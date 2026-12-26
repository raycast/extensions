import { lstat, readdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { outputNameFor, conversionsFor } from "../convert/registry";
import type { Capabilities } from "../convert/types";
import { dataFormatOf } from "../dev/structured";
import { candidateName, extensionOf } from "../filesystem/names";
import { compileFilter } from "../filter/filter";
import { createFileFolders, filesInside, skippedNote, syncTargets } from "./engine";
import { compareFolders, DEFAULT_IGNORE, listTree } from "../sync/compare";
import { planOneWay, summarizeActions, type SyncActionKind } from "../sync/plan";
import { expandHome } from "../finder/context";
import { renderDestination } from "../organize/plan";
import type { OrganizeRule } from "../organize/types";
import { planRenames, usesMetadata } from "../rename/plan";
import { readRenameMetadata } from "../media/rename-metadata";
import { describeStep } from "./engine";
import { isDestructive, type Workflow } from "./types";
import { mixMessage, otherOrigin, type SyncOrigins } from "./sync-origins";
import { expandVariables } from "./variables";

interface VItem {
  path: string;
  isDir: boolean;
  size: number;
  mtimeMs: number;
  birthtimeMs: number;
}

export interface DryRunStep {
  index: number;
  label: string;
  inputs: number;
  outputs: string[];
  changed: number;
  notes: string[];
  destructive: boolean;
  /** For Sync steps: what would happen to each item, per folder. */
  changes?: { folder: string; dest: string; items: SyncPreviewItem[] }[];
}

export interface SyncPreviewItem {
  kind: SyncActionKind;
  rel: string;
  reason?: string;
}

const name = (v: VItem) => basename(v.path);

/** Simulates a workflow without touching any file: what each step would receive and produce. */
export async function dryRunWorkflow(
  paths: string[],
  workflow: Workflow,
  ctx: {
    caps: Capabilities;
    rules: readonly OrganizeRule[];
    inputs: Record<string, string>;
    reviewDir: string;
    origins?: SyncOrigins;
    now?: Date;
  },
): Promise<DryRunStep[]> {
  const now = ctx.now ?? new Date();
  let items: VItem[] = await Promise.all(
    paths.map(async (p) => {
      const s = await lstat(p);
      return { path: p, isDir: s.isDirectory(), size: s.size, mtimeMs: s.mtimeMs, birthtimeMs: s.birthtimeMs };
    }),
  );
  const steps: DryRunStep[] = [];
  for (const [index, step] of workflow.steps.entries()) {
    const notes: string[] = [];
    const before = items.map((i) => i.path);
    let targets = items;
    let pass: VItem[] = [];
    if (step.when && step.type !== "filter") {
      const m = compileFilter({ ...step.when, includeFolders: true });
      targets = items.filter((i) => m({ name: name(i), isDir: i.isDir, size: i.size, mtimeMs: i.mtimeMs }));
      pass = items.filter((i) => !targets.includes(i));
    }
    let out: VItem[] = targets;
    const changes: NonNullable<DryRunStep["changes"]> = [];
    switch (step.type) {
      case "filter": {
        const m = compileFilter(step.filter);
        const fits = (i: VItem) => m({ name: name(i), isDir: i.isDir, size: i.size, mtimeMs: i.mtimeMs });
        out = [];
        for (const i of items) {
          if (fits(i)) out.push(i);
          else if (i.isDir) {
            // Same as running it: a selected folder stands for the files in it.
            const inside = await Promise.all(
              (await filesInside(i.path)).map(async (p) => {
                const s = await lstat(p);
                return { path: p, isDir: false, size: s.size, mtimeMs: s.mtimeMs, birthtimeMs: s.birthtimeMs };
              }),
            );
            const found = inside.filter(fits);
            out.push(...found);
            notes.push(`${found.length} ${found.length === 1 ? "file" : "files"} from ${name(i)}`);
          }
        }
        pass = [];
        break;
      }
      case "convert":
        out = targets.map((i) => {
          const resolved = conversionsFor(extensionOf(name(i)), ctx.caps).get(step.conversionId);
          if (!resolved) return i;
          return {
            ...i,
            path: join(
              dirname(i.path),
              outputNameFor(i.path, resolved.conversion, { maxDimension: step.maxDimension }),
            ),
          };
        });
        {
          const skipped = new Map<string, number>();
          for (const [k, o] of out.entries()) {
            if (o.path === targets[k].path) {
              const ext = extensionOf(name(o));
              skipped.set(ext, (skipped.get(ext) ?? 0) + 1);
            }
          }
          if (skipped.size) notes.push(skippedNote(skipped));
        }
        break;
      case "rename": {
        const listing = new Map<string, string[]>();
        for (const d of new Set(targets.map((t) => dirname(t.path)))) listing.set(d, await readdir(d).catch(() => []));
        const rules = {
          ...step.rules,
          template: expandVariables(step.rules.template, ctx.inputs, now),
          prefix: expandVariables(step.rules.prefix, ctx.inputs, now),
          suffix: expandVariables(step.rules.suffix, ctx.inputs, now),
        };
        const plan = planRenames(
          targets.map((t) => ({ path: t.path, isDirectory: t.isDir })),
          rules,
          {
            listing,
            now,
            metadata: usesMetadata(rules.template)
              ? await readRenameMetadata(targets.map((t) => t.path)).catch(() => undefined)
              : undefined,
          },
        );
        out = targets.map((t, k) => (plan[k].status === "ok" ? { ...t, path: plan[k].to } : t));
        const errors = plan.filter((p) => p.status === "error").length;
        if (errors) notes.push(`${errors} can't be renamed`);
        break;
      }
      case "compress": {
        if (!targets.length) break;
        const n = step.name
          ? expandVariables(step.name, ctx.inputs, now)
          : targets.length === 1
            ? name(targets[0])
            : "Archive";
        out = [
          {
            path: join(dirname(targets[0].path), /\.zip$/i.test(n) ? n : `${n}.zip`),
            isDir: false,
            size: 0,
            mtimeMs: now.getTime(),
            birthtimeMs: now.getTime(),
          },
        ];
        break;
      }
      case "copy":
      case "move": {
        const dest = expandHome(expandVariables(step.destination, ctx.inputs, now));
        const taken = new Set((await readdir(dest).catch(() => [] as string[])).map((x) => x.toLowerCase()));
        out = targets.map((t) => {
          let n = name(t);
          let k = 1;
          while (taken.has(n.toLowerCase())) n = candidateName(name(t), ++k, t.isDir);
          taken.add(n.toLowerCase());
          return { ...t, path: join(dest, n) };
        });
        if (step.type === "copy") notes.push("Originals stay where they are");
        break;
      }
      case "organize": {
        const rule = ctx.rules.find((r) => r.id === step.ruleId);
        if (!rule) {
          notes.push("The rule no longer exists");
          break;
        }
        const m = compileFilter(rule.filter);
        out = targets.map((t) => {
          if (!m({ name: name(t), isDir: t.isDir, size: t.size, mtimeMs: t.mtimeMs })) return t;
          const d = renderDestination(
            rule.destination,
            { name: name(t), path: t.path, size: t.size, mtimeMs: t.mtimeMs, birthtimeMs: t.birthtimeMs },
            rule,
          );
          return d.ok ? { ...t, path: join(dirname(t.path), d.rel, name(t)) } : t;
        });
        break;
      }
      case "formatData":
        notes.push(
          `${targets.filter((t) => dataFormatOf(extensionOf(name(t)))).length} data files would be reformatted in place`,
        );
        break;
      case "checksum":
        notes.push("Writes SHA256SUMS next to the files");
        break;
      case "tree":
        notes.push(`Writes TREE.md into ${targets.filter((t) => t.isDir).length} folder(s)`);
        break;
      case "copyPaths":
        notes.push("Copies the paths to the clipboard");
        break;
      case "review":
        out = targets.map((t) => ({ ...t, path: join(ctx.reviewDir, name(t)) }));
        break;
      case "trash":
        out = [];
        notes.push(`${targets.length} file(s) would go to the Trash`);
        break;
      case "sync": {
        const destRoot = expandHome(expandVariables(step.destination, ctx.inputs, now));
        const folders = targets.filter((t) => t.isDir);
        const files = targets.length - folders.length;
        if (files) notes.push(`${files} file(s) skipped: Sync works on folders`);
        out = targets.filter((t) => !t.isDir);
        const syncInto = syncTargets(
          folders.map((f) => f.path),
          destRoot,
        );
        for (const f of folders) {
          const dest = syncInto.get(f.path) as string;
          const other = await otherOrigin(ctx.origins ?? {}, dest, f.path);
          if (other) notes.push(`⚠︎ This step would stop: ${mixMessage(dest, f.path, other)}`);
          const exists = await lstat(dest).then(
            () => true,
            () => false,
          );
          if (exists) {
            const { entries } = await compareFolders(f.path, dest, { ignore: DEFAULT_IGNORE });
            const actions = planOneWay(entries, { mode: step.mode, conflicts: "skip" });
            const s = summarizeActions(actions);
            changes.push({
              folder: f.path,
              dest,
              items: actions.map(({ kind, rel, reason }) => ({ kind, rel, ...(reason ? { reason } : {}) })),
            });
            notes.push(
              `${name(f)}: ${s.copy} to copy, ${s.replace} to replace, ${s.remove} to remove` +
                (s.skip ? `, ${s.skip} left alone` : ""),
            );
          } else {
            notes.push(`${name(f)}: everything is copied into a new folder`);
            // An earlier step may only plan to make this folder, so it might not be there to list.
            const listed = await listTree(f.path, { ignore: DEFAULT_IGNORE }).catch(() => undefined);
            changes.push({
              folder: f.path,
              dest,
              items: [...(listed?.items.keys() ?? [])]
                .filter((rel) => !rel.includes("/"))
                .sort()
                .map((rel) => ({ kind: "copy", rel })),
            });
          }
          out.push({ ...f, path: dest });
        }
        if (step.mode === "mirror")
          notes.push("Replaced and removed items are kept in “.FileKit Versions”, and Undo restores them");
        break;
      }
      case "createFile": {
        const n = expandVariables(step.name, ctx.inputs, now).trim();
        const dirs = createFileFolders(targets);
        const what = step.from === "clipboard" ? `Saves the clipboard as “${n}”` : `Creates “${n}”`;
        notes.push(dirs.length === 1 ? `${what} in ${basename(dirs[0])}` : `${what} in ${dirs.length} folders`);
        out = targets;
        break;
      }
    }
    items = [...out, ...pass];
    const after = items.map((i) => i.path);
    steps.push({
      index,
      label: describeStep(step),
      inputs: before.length,
      outputs: after,
      changed: after.filter((p) => !before.includes(p)).length + (step.type === "trash" ? targets.length : 0),
      notes,
      destructive: isDestructive(step),
      ...(changes.length ? { changes } : {}),
    });
  }
  return steps;
}
