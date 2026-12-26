import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import { formatPaths } from "../actions/paths";
import type { ClipboardFile } from "../clipboard/content";
import { compressItems } from "../archive/archive";
import { conversionsFor, convertFile } from "../convert/registry";
import type { Capabilities } from "../convert/types";
import { buildManifest } from "../dev/manifest";
import { replaceContents } from "../dev/replace";
import { dataFormatOf, formatJson, formatXml, formatYaml } from "../dev/structured";
import { directoryTree } from "../dev/tree";
import { FileKitError } from "../errors";
import { type ConflictHandlers, copyIntoExclusive, createFile } from "../filesystem/create";
import { extensionOf, hasRealExtension, nameKey } from "../filesystem/names";
import { compareWithDisk, fingerprint, type Fingerprint } from "../filesystem/stat";
import { copyInto, moveInto } from "../filesystem/transfer";
import { compileFilter, type EntryLike, validateFilter } from "../filter/filter";
import { expandHome } from "../finder/context";
import type { OperationItem, OperationType } from "../operations/types";
import { ensureFolder, executeMoves, planIntoFolder } from "../organize/execute";
import { planOrganize } from "../organize/plan";
import type { OrganizeRule } from "../organize/types";
import { DEFAULT_RULES, planRenames, type RenameRules, usesMetadata } from "../rename/plan";
import { readRenameMetadata } from "../media/rename-metadata";
import { relocateAll } from "../rename/relocate";
import { compareFolders, DEFAULT_IGNORE } from "../sync/compare";
import { executeSync } from "../sync/execute";
import { planOneWay, type SyncMode } from "../sync/plan";
import { renderTemplate } from "../templates/render";
import { mapLimit } from "../scan/limit";
import type { ScanEntry } from "../scan/walk";
import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "../storage/versioned";
import { conversionLabel, WORKFLOW_CONVERSIONS } from "./catalog";
import {
  type ErrorPolicy,
  MAX_CREATE_CONTENT,
  MAX_STEPS,
  type Workflow,
  type WorkflowInput,
  type WorkflowStep,
} from "./types";
import { mixMessage, otherOrigin, type SyncOrigins } from "./sync-origins";
import { expandVariables } from "./variables";

const PATH_FORMATS = new Set(["path", "quoted", "name", "stem", "parent", "relative", "tilde"]);

export function describeStep(step: WorkflowStep): string {
  const when = step.when && Object.keys(step.when).length ? " (some files)" : "";
  switch (step.type) {
    case "filter":
      return "Keep Only Matching Files";
    case "convert":
      return (
        (step.conversionId === "image:resize"
          ? `Resize to ${step.maxDimension ?? 1600} px`
          : conversionLabel(step.conversionId)) + when
      );
    case "rename": {
      const parts: string[] = [];
      if (step.rules.find) parts.push(`replace “${step.rules.find}”`);
      if (step.rules.template !== "{name}") parts.push(`name “${step.rules.template}”`);
      if (step.rules.caseMode !== "keep") parts.push(step.rules.caseMode);
      if (step.rules.prefix) parts.push(`prefix “${step.rules.prefix}”`);
      if (step.rules.suffix) parts.push(`suffix “${step.rules.suffix}”`);
      return `Rename${parts.length ? `: ${parts.join(", ")}` : ""}${when}`;
    }
    case "compress":
      return `Compress to Zip${step.name ? ` “${step.name}”` : ""}${when}`;
    case "copy":
      return `Copy to ${basename(step.destination) || step.destination}${when}`;
    case "move":
      return `Move to ${basename(step.destination) || step.destination}${when}`;
    case "organize":
      return `Organize${when}`;
    case "formatData":
      return `Format JSON, YAML and XML${when}`;
    case "checksum":
      return "Write SHA256SUMS";
    case "tree":
      return "Write TREE.md for folders";
    case "copyPaths":
      return "Copy Result Paths";
    case "review":
      return `Move to Review Folder${when}`;
    case "trash":
      return `Move to Trash${when}`;
    case "sync":
      return `Sync into ${basename(step.destination) || step.destination} (${SYNC_MODE_LABELS[step.mode]})${when}`;
    case "createFile":
      return `Create “${step.name}”${step.from === "clipboard" ? " from the clipboard" : ""}${when}`;
  }
}

export const SYNC_MODE_LABELS: Record<SyncMode, string> = {
  update: "Update",
  "copy-new": "Add Only",
  mirror: "Mirror",
};

/** Whether `inner` is `outer` or inside it. */
export function isWithin(inner: string, outer: string): boolean {
  const rel = relative(outer, inner);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * Where each folder is synced to: a folder with the same name inside the step's destination. Folders that
 * share a name get their parents' names in front ("a - src", "b - src"), so they never mix. The names come
 * from the paths and not the order, so the same selection always syncs into the same places.
 */
export function syncTargets(folders: readonly string[], destination: string): Map<string, string> {
  const parts = new Map([...new Set(folders)].map((f) => [f, f.split("/").filter(Boolean)]));
  const depth = new Map([...parts.keys()].map((f) => [f, 1]));
  const nameOf = (f: string) => (parts.get(f) as string[]).slice(-(depth.get(f) as number)).join(" - ");
  const clashes = () => {
    const groups = new Map<string, string[]>();
    for (const f of parts.keys()) {
      const key = nameKey(nameOf(f));
      groups.set(key, [...(groups.get(key) ?? []), f]);
    }
    return [...groups.values()].filter((g) => g.length > 1).flat();
  };
  for (;;) {
    const growable = clashes().filter((f) => (depth.get(f) as number) < (parts.get(f) as string[]).length);
    if (growable.length === 0) break;
    for (const f of growable) depth.set(f, (depth.get(f) as number) + 1);
  }
  const stuck = new Set(clashes());
  const tag = (f: string) => ` (${createHash("sha256").update(f).digest("hex").slice(0, 8)})`;
  return new Map([...parts.keys()].map((f) => [f, join(destination, nameOf(f) + (stuck.has(f) ? tag(f) : ""))]));
}

/** The folders a Create File step writes into: the selected folders, or every folder that holds selected files. */
export function createFileFolders(items: { path: string; isDir: boolean }[]): string[] {
  const folders = items.filter((i) => i.isDir).map((i) => i.path);
  return [...new Set(folders.length ? folders : items.map((i) => dirname(i.path)))];
}

/** The name for a file saved from the clipboard: the clipboard's own type is added unless the name has one. */
export function clipboardFileName(name: string, extension: string): string {
  return !extension || hasRealExtension(name) ? name : `${name}.${extension}`;
}

export function isValidCreateName(name: string): boolean {
  const n = name.trim();
  return n.length > 0 && n.length <= 200 && !n.includes("/") && n !== "." && n !== "..";
}

export interface StepRecord {
  type: OperationType;
  label: string;
  items: OperationItem[];
  createdFolders?: string[];
}

export interface WorkflowContext {
  caps: Capabilities;
  handlers: ConflictHandlers;
  quality: number;
  signal?: AbortSignal;
  onStep?: (index: number, step: WorkflowStep) => void;
  rules?: readonly OrganizeRule[];
  backupRoot?: string;
  reviewDir?: () => string;
  trash?: (paths: string[]) => Promise<void>;
  copyText?: (text: string) => Promise<void>;
  /** Reads the clipboard for Create File steps. Left out for runs nobody started by hand. */
  readClipboard?: () => Promise<ClipboardFile>;
  /** Remembers where each sync came from, so two folders' copies never mix across runs. */
  origins?: { read: () => Promise<SyncOrigins>; remember: (dest: string, source: string) => Promise<unknown> };
  inputs?: Record<string, string>;
  now?: Date;
  /** Called after each step with its journal records, so they can be saved as the run goes. */
  onRecords?: (records: StepRecord[]) => Promise<void>;
}

export type StepStatus = "done" | "skipped" | "failed" | "not-run";

export interface StepLog {
  index: number;
  label: string;
  status: StepStatus;
  inputs: number;
  outputs: number;
  durationMs: number;
  notes: string[];
  error?: string;
}

export type RunStatus = "success" | "partial" | "failed" | "cancelled";

export interface WorkflowResult {
  paths: string[];
  records: StepRecord[];
  notes: string[];
  removedIntermediates: number;
  logs: StepLog[];
  status: RunStatus;
  failedStep?: number;
}

/** The visible files directly inside a folder (not in its subfolders), sorted by name. */
export async function filesInside(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isFile() && !e.name.startsWith("."))
    .map((e) => `${dir}/${e.name}`)
    .sort((a, b) => a.localeCompare(b));
}

/** "8 skipped: this step doesn't take PNG files". */
export function skippedNote(byExtension: Map<string, number>): string {
  const total = [...byExtension.values()].reduce((a, b) => a + b, 0);
  const kinds = [...byExtension.keys()].map((e) => (e ? e.toUpperCase() : "extensionless"));
  const list = kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} or ${kinds.at(-1)}` : kinds[0];
  return `${total} skipped: this step doesn't take ${list} files`;
}

async function entryOf(
  path: string,
): Promise<
  EntryLike &
    Pick<ScanEntry, "path" | "rel" | "depth" | "isLink" | "isBundle" | "birthtimeMs" | "dev" | "ino" | "nlink">
> {
  const s = await lstat(path);
  return {
    path,
    rel: basename(path),
    name: basename(path),
    depth: 0,
    isDir: s.isDirectory(),
    isLink: s.isSymbolicLink(),
    isBundle: false,
    size: s.size,
    mtimeMs: s.mtimeMs,
    birthtimeMs: s.birthtimeMs,
    dev: s.dev,
    ino: s.ino,
    nlink: s.nlink,
  };
}

async function produced(path: string): Promise<OperationItem | undefined> {
  const print = await fingerprint(path, { tree: true });
  return print ? { path, fingerprint: print } : undefined;
}

/** The deepest folder that holds all the paths; the first one's folder if they only share the disk. */
export function commonParent(paths: string[]): string {
  const dirs = paths.map((p) => dirname(p));
  let common = dirs[0];
  while (common !== "/" && !dirs.every((d) => isWithin(d, common))) common = dirname(common);
  return common === "/" ? dirs[0] : common;
}

export function resolveDestination(text: string, inputs: Record<string, string>, now: Date): string {
  const expanded = expandHome(expandVariables(text.trim(), inputs, now));
  if (!isAbsolute(expanded)) throw new FileKitError("invalid-destination", `“${text}” isn't an absolute folder path`);
  return expanded;
}

async function ensureDestination(dest: string): Promise<string[]> {
  const exists = await lstat(dest).then(
    (s) => s.isDirectory(),
    () => false,
  );
  if (exists) return [];
  await mkdir(dirname(dest), { recursive: true });
  return ensureFolder(dest, dirname(dest));
}

function expandRules(rules: RenameRules, inputs: Record<string, string>, now: Date): RenameRules {
  const x = (t: string) => expandVariables(t, inputs, now);
  return {
    ...rules,
    template: x(rules.template),
    prefix: x(rules.prefix),
    suffix: x(rules.suffix),
    replace: x(rules.replace),
  };
}

interface StepOutcome {
  outputs: string[];
  records: StepRecord[];
  notes: string[];
  made?: string[];
  consumed?: string[];
}

/** Changes a step made before it failed or was cancelled; they are still recorded, so they can be undone. */
interface PartialOutcome {
  records: StepRecord[];
  made: string[];
}

/** Attaches a step's completed changes to its error, so a failing step doesn't lose them. */
function withPartial(error: unknown, partial: PartialOutcome): unknown {
  if (error && typeof error === "object") Object.assign(error, { partial });
  return error;
}

function partialOf(error: unknown): PartialOutcome | undefined {
  const p = (error as { partial?: PartialOutcome } | undefined)?.partial;
  return p && Array.isArray(p.records) && Array.isArray(p.made) ? p : undefined;
}

/** Runs one step on the items it applies to; the others pass through. */
async function execStep(
  step: WorkflowStep,
  items: string[],
  ctx: WorkflowContext,
  workflowName: string,
): Promise<StepOutcome> {
  const now = ctx.now ?? new Date();
  const inputs = ctx.inputs ?? {};
  const label = `${workflowName}: ${describeStep(step)}`;
  let targets = items;
  let passThrough: string[] = [];
  if (step.when && step.type !== "filter") {
    const match = compileFilter({ ...step.when, includeFolders: true });
    const entries = await Promise.all(items.map(entryOf));
    targets = items.filter((_, i) => match(entries[i]));
    passThrough = items.filter((_, i) => !match(entries[i]));
  }
  const notes: string[] = [];

  switch (step.type) {
    case "filter": {
      const match = compileFilter(step.filter);
      const entries = await Promise.all(items.map(entryOf));
      const kept: string[] = [];
      let left = 0;
      for (const [i, item] of items.entries()) {
        if (match(entries[i])) {
          kept.push(item);
        } else if (entries[i].isDir) {
          // A selected folder stands for the files in it, so "Photos" works like selecting the photos.
          const inside = await filesInside(item);
          const found = (await Promise.all(inside.map(entryOf))).filter(match).map((e) => e.path);
          kept.push(...found);
          notes.push(`${found.length} ${found.length === 1 ? "file" : "files"} from ${basename(item)}`);
          left += inside.length - found.length;
        } else {
          left += 1;
        }
      }
      if (left) notes.push(`${left} left out`);
      return { outputs: kept, records: [], notes };
    }
    case "convert": {
      const items2: OperationItem[] = [];
      const made: string[] = [];
      const consumed: string[] = [];
      const unsupported = new Map<string, number>();
      const run = async (path: string) => {
        const ext = extensionOf(basename(path));
        if (!conversionsFor(ext, ctx.caps).has(step.conversionId)) {
          unsupported.set(ext, (unsupported.get(ext) ?? 0) + 1);
          return path;
        }
        const result = await convertFile(
          path,
          step.conversionId,
          { quality: ctx.quality, maxDimension: step.maxDimension, signal: ctx.signal },
          ctx.caps,
          ctx.handlers,
        );
        if (result.status !== "created") return path;
        const item = await produced(result.path);
        if (item) items2.push(item);
        made.push(result.path);
        consumed.push(path);
        return result.path;
      };
      let outputs: string[];
      try {
        outputs = step.parallel
          ? await mapLimit(targets, 3, run, ctx.signal)
          : await (async () => {
              const out: string[] = [];
              for (const t of targets) out.push(await run(t));
              return out;
            })();
      } catch (error) {
        throw withPartial(error, {
          records: items2.length ? [{ type: "convert", label, items: items2 }] : [],
          made,
        });
      }
      if (unsupported.size) notes.push(skippedNote(unsupported));
      return {
        outputs: [...outputs, ...passThrough],
        records: items2.length ? [{ type: "convert", label, items: items2 }] : [],
        notes,
        made,
        consumed,
      };
    }
    case "rename": {
      const listing = new Map<string, string[]>();
      for (const dir of new Set(targets.map((p) => dirname(p)))) listing.set(dir, await readdir(dir));
      const infos = await Promise.all(
        targets.map(async (p) => ({ path: p, isDirectory: (await lstat(p)).isDirectory() })),
      );
      const rules = expandRules(step.rules, inputs, now);
      const metadata = usesMetadata(rules.template) ? await readRenameMetadata(targets) : undefined;
      const plan = planRenames(infos, rules, { listing, now, metadata });
      const ready = plan.filter((p) => p.status === "ok");
      const result = await relocateAll(ready.map((p) => ({ from: p.from, to: p.to })));
      const moved = new Map(result.done.map((r) => [r.from, r.to]));
      const recs: OperationItem[] = [];
      for (const r of result.done) {
        const print = await fingerprint(r.to, { tree: true });
        if (print) recs.push({ path: r.to, originalPath: r.from, fingerprint: print });
      }
      const problems = plan.filter((p) => p.status === "error").length + result.failed.length;
      if (problems) notes.push(`${problems} not renamed`);
      return {
        outputs: [...targets.map((p) => moved.get(p) ?? p), ...passThrough],
        records: recs.length ? [{ type: "rename", label, items: recs }] : [],
        notes,
      };
    }
    case "compress": {
      if (targets.length === 0) return { outputs: passThrough, records: [], notes };
      const result = await compressItems(targets, ctx.handlers, {
        signal: ctx.signal,
        name: step.name ? expandVariables(step.name, inputs, now) : undefined,
      });
      if (result.status !== "created")
        return { outputs: items, records: [], notes: ["Archive name was taken; skipped"] };
      const item = await produced(result.path);
      return {
        outputs: [result.path, ...passThrough],
        records: item ? [{ type: "compress", label, items: [item] }] : [],
        notes,
        made: [result.path],
        consumed: targets,
      };
    }
    case "copy":
    case "move": {
      const dest = resolveDestination(step.destination, inputs, now);
      const createdFolders = await ensureDestination(dest);
      const recs: OperationItem[] = [];
      const outputs: string[] = [];
      try {
        for (const path of targets) {
          if (step.type === "move" && dirname(path) === dest) {
            outputs.push(path);
            continue;
          }
          const result =
            step.type === "copy" ? await copyInto(path, dest, ctx.handlers) : await moveInto(path, dest, ctx.handlers);
          if (result.status !== "created") {
            outputs.push(path);
            continue;
          }
          const item = await produced(result.path);
          if (item) recs.push(step.type === "move" ? { ...item, originalPath: path } : item);
          outputs.push(result.path);
        }
      } catch (error) {
        throw withPartial(error, {
          records:
            recs.length || createdFolders.length ? [{ type: step.type, label, items: recs, createdFolders }] : [],
          made: [],
        });
      }
      return {
        outputs: [...outputs, ...passThrough],
        records: recs.length || createdFolders.length ? [{ type: step.type, label, items: recs, createdFolders }] : [],
        notes,
      };
    }
    case "organize": {
      const rule = ctx.rules?.find((r) => r.id === step.ruleId);
      if (!rule) throw new FileKitError("not-supported", "The organize rule for this step no longer exists");
      const outputs: string[] = [];
      const records: StepRecord[] = [];
      const byParent = new Map<string, string[]>();
      for (const t of targets) byParent.set(dirname(t), [...(byParent.get(dirname(t)) ?? []), t]);
      try {
        for (const [root, paths] of byParent) {
          const entries = (await Promise.all(paths.map(entryOf))) as unknown as ScanEntry[];
          const match = compileFilter({ ...rule.filter, includeFolders: rule.filter.includeFolders });
          const plan = await planOrganize(root, entries.filter(match), rule, (d) => readdir(d).catch(() => undefined));
          const run = await executeMoves(root, plan);
          const moved = new Map(run.items.map((i) => [i.originalPath as string, i.path]));
          outputs.push(...paths.map((p) => moved.get(p) ?? p));
          if (run.items.length || run.createdFolders.length)
            records.push({ type: "organize", label, items: run.items, createdFolders: run.createdFolders });
          if (run.failed.length) notes.push(`${run.failed.length} not moved`);
        }
      } catch (error) {
        throw withPartial(error, { records, made: [] });
      }
      return { outputs: [...outputs, ...passThrough], records, notes };
    }
    case "formatData": {
      if (!ctx.backupRoot) throw new FileKitError("not-supported", "Formatting needs a backup folder");
      const recs: OperationItem[] = [];
      try {
        for (const path of targets) {
          const fmt = dataFormatOf(extensionOf(basename(path)));
          if (!fmt) continue;
          const text = await readFile(path, "utf8");
          const out = fmt === "json" ? formatJson(text) : fmt === "yaml" ? formatYaml(text) : formatXml(text);
          if (out === text) continue;
          const { backupPath } = await replaceContents(path, out, ctx.backupRoot);
          const print = await fingerprint(path);
          if (print) recs.push({ path, fingerprint: print, backupPath });
        }
      } catch (error) {
        throw withPartial(error, { records: recs.length ? [{ type: "edit", label, items: recs }] : [], made: [] });
      }
      notes.push(`${recs.length} formatted`);
      return { outputs: items, records: recs.length ? [{ type: "edit", label, items: recs }] : [], notes };
    }
    case "checksum": {
      if (targets.length === 0) return { outputs: items, records: [], notes };
      const root = commonParent(targets);
      const text = await buildManifest(root, targets, ctx.signal);
      const result = await createFile(
        { dir: root, name: "SHA256SUMS", content: text },
        { ...ctx.handlers, policy: "keep-both" },
      );
      const item = await produced(result.path);
      return {
        outputs: items,
        records: item ? [{ type: "create-file", label, items: [item] }] : [],
        notes: [`${basename(result.path)} written`],
      };
    }
    case "tree": {
      const recs: OperationItem[] = [];
      try {
        for (const path of targets) {
          if (!(await lstat(path)).isDirectory()) continue;
          const tree = await directoryTree(path);
          const result = await createFile(
            { dir: path, name: "TREE.md", content: `# ${basename(path)}\n\n\`\`\`\n${tree.text}\`\`\`\n` },
            { ...ctx.handlers, policy: "keep-both" },
          );
          const item = await produced(result.path);
          if (item) recs.push(item);
        }
      } catch (error) {
        throw withPartial(error, {
          records: recs.length ? [{ type: "create-file", label, items: recs }] : [],
          made: [],
        });
      }
      return {
        outputs: items,
        records: recs.length ? [{ type: "create-file", label, items: recs }] : [],
        notes: [`${recs.length} tree${recs.length === 1 ? "" : "s"} written`],
      };
    }
    case "copyPaths": {
      if (ctx.copyText) await ctx.copyText(await formatPaths(items, step.format));
      return { outputs: items, records: [], notes: [`Copied ${items.length} path${items.length === 1 ? "" : "s"}`] };
    }
    case "review": {
      if (!ctx.reviewDir) throw new FileKitError("not-supported", "No review folder is available");
      if (targets.length === 0) return { outputs: passThrough, records: [], notes };
      const dir = ctx.reviewDir();
      const created = await ensureFolder(dir, homedir());
      const run = await executeMoves(dir, await planIntoFolder(targets, dir));
      const moved = new Map(run.items.map((i) => [i.originalPath as string, i.path]));
      return {
        outputs: [...targets.map((p) => moved.get(p) ?? p), ...passThrough],
        records: [{ type: "organize", label, items: run.items, createdFolders: [...created, ...run.createdFolders] }],
        notes,
      };
    }
    case "sync": {
      const destRoot = resolveDestination(step.destination, inputs, now);
      const folders: string[] = [];
      let files = 0;
      for (const t of targets) {
        if ((await lstat(t)).isDirectory()) folders.push(t);
        else files += 1;
      }
      if (files) notes.push(`${files} file${files === 1 ? "" : "s"} skipped: Sync works on folders`);
      const records: StepRecord[] = [];
      const outputs: string[] = [];
      const passed = targets.filter((t) => !folders.includes(t));
      const syncInto = syncTargets(folders, destRoot);
      const failed: string[] = [];
      // Checked for every folder first, so nothing is changed when one of them can't go ahead.
      const origins = (await ctx.origins?.read()) ?? {};
      for (const [folder, dest] of syncInto) {
        const other = await otherOrigin(origins, dest, folder);
        if (other) throw new FileKitError("invalid-destination", mixMessage(dest, folder, other));
      }
      try {
        for (const folder of folders) {
          if (ctx.signal?.aborted) throw new FileKitError("aborted", "Cancelled");
          const dest = syncInto.get(folder) as string;
          if (isWithin(dest, folder) || isWithin(folder, dest))
            throw new FileKitError("invalid-destination", `Can't sync ${basename(folder)} into itself`);
          const createdFolders = await ensureDestination(dest);
          await ctx.origins?.remember(dest, folder);
          const { entries } = await compareFolders(folder, dest, { ignore: DEFAULT_IGNORE, signal: ctx.signal });
          const actions = planOneWay(entries, { mode: step.mode, conflicts: "skip" });
          const result = await executeSync(
            actions,
            { a: folder, b: dest },
            { handlers: ctx.handlers, signal: ctx.signal, sideNames: { a: basename(folder), b: basename(dest) } },
          );
          if (result.items.length || createdFolders.length || result.createdFolders.length)
            records.push({
              type: "sync",
              label: `${label}: ${basename(folder)}`,
              items: result.items,
              createdFolders: [...createdFolders, ...result.createdFolders],
            });
          if (result.cancelled) throw new FileKitError("aborted", "Cancelled");
          const skipped = actions.filter((a) => a.kind === "skip").length;
          notes.push(
            `${basename(folder)}: ${result.done} change${result.done === 1 ? "" : "s"}` +
              (skipped ? `, ${skipped} left alone` : "") +
              (result.failed.length ? `, ${result.failed.length} failed` : ""),
          );
          failed.push(...result.failed.map((f) => `${basename(folder)}/${f.rel} (${f.reason})`));
          outputs.push(dest);
        }
        // Every folder gets its turn first; then the step fails, so its error policy applies.
        if (failed.length)
          throw new FileKitError(
            "command-failed",
            `${failed.length} item${failed.length === 1 ? "" : "s"} couldn't be synced: ${failed.slice(0, 3).join(", ")}` +
              (failed.length > 3 ? ` and ${failed.length - 3} more` : ""),
          );
      } catch (error) {
        throw withPartial(error, { records, made: [] });
      }
      return { outputs: [...outputs, ...passed, ...passThrough], records, notes };
    }
    case "createFile": {
      const name = expandVariables(step.name, inputs, now).trim();
      if (!isValidCreateName(name)) throw new FileKitError("invalid-name", `“${name}” isn't a valid file name`);
      const infos = await Promise.all(targets.map(async (p) => ({ path: p, isDir: (await lstat(p)).isDirectory() })));
      const recs: OperationItem[] = [];
      try {
        if (step.from === "clipboard") {
          if (!ctx.readClipboard)
            throw new FileKitError("not-supported", "The clipboard is only read when you run the workflow yourself");
          const clip = await ctx.readClipboard();
          const fileName = clipboardFileName(name, clip.extension);
          for (const dir of createFileFolders(infos)) {
            const keepBoth: ConflictHandlers = { ...ctx.handlers, policy: "keep-both" };
            const result =
              clip.kind === "copy"
                ? await copyIntoExclusive(clip.source, clip.isDirectory, dir, fileName, keepBoth)
                : await createFile({ dir, name: fileName, content: clip.content }, keepBoth);
            if (result.status !== "created") continue;
            const item = await produced(result.path);
            if (item) recs.push(item);
          }
          return {
            outputs: items,
            records: recs.length ? [{ type: "create-file", label, items: recs }] : [],
            notes: [`${recs.length} file${recs.length === 1 ? "" : "s"} created from the clipboard`],
          };
        }
        for (const dir of createFileFolders(infos)) {
          const content = step.content
            ? // {{date}} first: the workflow's own {date} would match inside it and leave the outer braces.
              expandVariables(renderTemplate(step.content, { fileName: name, folderPath: dir, now }), inputs, now)
            : undefined;
          const result = await createFile({ dir, name, content }, { ...ctx.handlers, policy: "keep-both" });
          if (result.status !== "created") continue;
          const item = await produced(result.path);
          if (item) recs.push(item);
        }
      } catch (error) {
        throw withPartial(error, {
          records: recs.length ? [{ type: "create-file", label, items: recs }] : [],
          made: [],
        });
      }
      return {
        outputs: items,
        records: recs.length ? [{ type: "create-file", label, items: recs }] : [],
        notes: [`${recs.length} file${recs.length === 1 ? "" : "s"} created`],
      };
    }
    case "trash": {
      if (!ctx.trash) throw new FileKitError("not-supported", "Trash isn't available here");
      if (targets.length) await ctx.trash(targets);
      return {
        outputs: passThrough,
        records: [],
        notes: [`${targets.length} moved to the Trash (restore from Finder)`],
      };
    }
  }
}

/**
 * Runs the steps in order. Each step works on the previous step's outputs; files a step doesn't
 * apply to pass through. A failing step follows its policy: stop (default), skip, or retry twice.
 * The run never throws for a step error: it reports a "failed" status so the caller can roll back.
 */
export async function runWorkflow(paths: string[], workflow: Workflow, ctx: WorkflowContext): Promise<WorkflowResult> {
  let current = [...paths];
  const records: StepRecord[] = [];
  const notes: string[] = [];
  const logs: StepLog[] = workflow.steps.map((s, index) => ({
    index,
    label: describeStep(s),
    status: "not-run",
    inputs: 0,
    outputs: 0,
    durationMs: 0,
    notes: [],
  }));
  const madeHere = new Map<string, Fingerprint>();
  const consumed = new Set<string>();
  let status: RunStatus = "success";
  let failedStep: number | undefined;

  for (const [index, step] of workflow.steps.entries()) {
    if (ctx.signal?.aborted) {
      status = "cancelled";
      break;
    }
    ctx.onStep?.(index, step);
    const log = logs[index];
    log.inputs = current.length;
    const started = Date.now();
    const policy: ErrorPolicy = step.onError ?? "stop";
    let outcome: StepOutcome | undefined;
    let lastError: unknown;
    for (let attempt = 0; attempt < (policy === "retry" ? 3 : 1); attempt += 1) {
      try {
        outcome = await execStep(step, current, ctx, workflow.name);
        break;
      } catch (error) {
        lastError = error;
        // Keep whatever the step finished before it failed, so Undo and Roll Back can reverse it.
        const partial = partialOf(error);
        if (partial?.records.length) {
          records.push(...partial.records);
          await ctx.onRecords?.(partial.records);
          const count = partial.records.reduce((n, r) => n + r.items.length, 0);
          notes.push(
            `${describeStep(step)}: ${count} change${count === 1 ? "" : "s"} made before the error can be undone`,
          );
        }
        for (const m of partial?.made ?? []) {
          const print = await fingerprint(m, { tree: true });
          if (print) madeHere.set(m, print);
        }
        if (ctx.signal?.aborted) break;
      }
    }
    log.durationMs = Date.now() - started;
    if (!outcome) {
      log.error = lastError instanceof Error ? lastError.message : String(lastError);
      if (ctx.signal?.aborted) {
        log.status = "failed";
        status = "cancelled";
        break;
      }
      if (policy === "skip") {
        log.status = "skipped";
        log.outputs = current.length;
        notes.push(`${log.label}: skipped after an error (${log.error})`);
        status = "partial";
        continue;
      }
      log.status = "failed";
      status = "failed";
      failedStep = index;
      break;
    }
    log.status = "done";
    log.outputs = outcome.outputs.length;
    log.notes = outcome.notes;
    notes.push(...outcome.notes.map((n) => `${log.label}: ${n}`));
    records.push(...outcome.records);
    if (outcome.records.length) await ctx.onRecords?.(outcome.records);
    for (const m of outcome.made ?? []) {
      const print = await fingerprint(m, { tree: true });
      if (print) madeHere.set(m, print);
    }
    for (const c of outcome.consumed ?? []) consumed.add(c);
    current = outcome.outputs;
  }

  let removedIntermediates = 0;
  if (workflow.removeIntermediates && status !== "failed") {
    for (const [path, print] of madeHere) {
      if (consumed.has(path) && !current.includes(path) && (await compareWithDisk(path, print)) === "same") {
        await rm(path, { recursive: true, force: true });
        removedIntermediates += 1;
      }
    }
  }
  return { paths: current, records, notes, removedIntermediates, logs, status, failedStep };
}

// ── Validation and storage ─────────────────────────────────────────────────

const CONVERSION_IDS = new Set(WORKFLOW_CONVERSIONS.map((c) => c.id));
const SYNC_MODES = new Set<string>(["update", "copy-new", "mirror"]);

function validateRules(value: unknown): RenameRules | undefined {
  if (!isRecord(value)) return undefined;
  const r: RenameRules = { ...DEFAULT_RULES };
  for (const key of Object.keys(DEFAULT_RULES) as (keyof RenameRules)[]) {
    const v = value[key];
    if (v === undefined) continue;
    if (typeof v !== typeof DEFAULT_RULES[key]) return undefined;
    (r as unknown as Record<string, unknown>)[key] = v;
  }
  return r;
}

function commonFields(value: Record<string, unknown>): Pick<WorkflowStep, "when" | "onError"> | undefined {
  const out: Pick<WorkflowStep, "when" | "onError"> = {};
  if (value.when !== undefined) {
    const f = validateFilter(value.when);
    if (!f.ok) return undefined;
    if (Object.keys(f.filter).length) out.when = f.filter;
  }
  if (value.onError === "skip" || value.onError === "retry") out.onError = value.onError;
  return out;
}

const destination = (v: unknown) =>
  typeof v === "string" && v.trim().length > 0 && v.length < 500 && (v.startsWith("/") || v.startsWith("~"));

export function validateStep(value: unknown): WorkflowStep | undefined {
  if (!isRecord(value)) return undefined;
  const common = commonFields(value);
  if (!common) return undefined;
  switch (value.type) {
    case "filter": {
      const f = validateFilter(value.filter ?? {});
      return f.ok ? { type: "filter", filter: f.filter } : undefined;
    }
    case "convert": {
      if (typeof value.conversionId !== "string" || !CONVERSION_IDS.has(value.conversionId)) return undefined;
      const dim =
        typeof value.maxDimension === "number" && value.maxDimension >= 1 && value.maxDimension <= 20000
          ? Math.round(value.maxDimension)
          : undefined;
      return {
        ...common,
        type: "convert",
        conversionId: value.conversionId,
        ...(dim ? { maxDimension: dim } : {}),
        ...(value.parallel === true ? { parallel: true } : {}),
      };
    }
    case "rename": {
      const rules = validateRules(value.rules);
      return rules ? { ...common, type: "rename", rules } : undefined;
    }
    case "compress":
      return {
        ...common,
        type: "compress",
        ...(typeof value.name === "string" && value.name.trim() && !value.name.includes("/")
          ? { name: value.name.trim().slice(0, 100) }
          : {}),
      };
    case "copy":
    case "move":
      return destination(value.destination)
        ? { ...common, type: value.type, destination: value.destination as string }
        : undefined;
    case "organize":
      return typeof value.ruleId === "string" && value.ruleId.length < 80
        ? { ...common, type: "organize", ruleId: value.ruleId }
        : undefined;
    case "formatData":
    case "checksum":
    case "tree":
    case "review":
    case "trash":
      return { ...common, type: value.type };
    case "sync":
      return destination(value.destination) && SYNC_MODES.has(value.mode as string)
        ? { ...common, type: "sync", destination: value.destination as string, mode: value.mode as SyncMode }
        : undefined;
    case "createFile":
      return typeof value.name === "string" &&
        isValidCreateName(value.name) &&
        (value.content === undefined ||
          (typeof value.content === "string" && value.content.length <= MAX_CREATE_CONTENT))
        ? {
            ...common,
            type: "createFile",
            name: value.name.trim(),
            ...(value.from === "clipboard"
              ? { from: "clipboard" as const }
              : typeof value.content === "string" && value.content
                ? { content: value.content }
                : {}),
          }
        : undefined;
    case "copyPaths":
      return {
        ...common,
        type: "copyPaths",
        format: (PATH_FORMATS.has(value.format as string) ? value.format : "path") as never,
      };
    default:
      return undefined;
  }
}

function validateInputs(value: unknown): WorkflowInput[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (i): i is Record<string, unknown> =>
        isRecord(i) && typeof i.key === "string" && /^[A-Za-z0-9_-]{1,30}$/.test(i.key),
    )
    .slice(0, 10)
    .map((i) => ({
      key: i.key as string,
      label: typeof i.label === "string" && i.label.trim() ? i.label.trim().slice(0, 60) : (i.key as string),
      defaultValue: typeof i.defaultValue === "string" ? i.defaultValue.slice(0, 200) : "",
    }));
}

export function validateWorkflow(value: unknown): Workflow | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || !/^workflow-[a-f0-9-]{36}$/.test(value.id)) return undefined;
  if (typeof value.name !== "string" || !value.name.trim() || value.name.length > 60) return undefined;
  if (!Array.isArray(value.steps) || value.steps.length > MAX_STEPS) return undefined;
  const steps = value.steps.map(validateStep);
  if (steps.some((s) => s === undefined)) return undefined;
  return {
    id: value.id,
    name: value.name.trim(),
    steps: steps as WorkflowStep[],
    removeIntermediates: value.removeIntermediates !== false,
    inputs: validateInputs(value.inputs),
  };
}

export function newWorkflow(name: string): Workflow {
  return { id: `workflow-${randomUUID()}`, name, steps: [], removeIntermediates: true, inputs: [] };
}

/** Version 1 workflows had no inputs and fewer step types; their steps are valid version 2 steps as-is. */
export const workflowsSpec: VersionedSpec<Workflow[]> = {
  key: "workflows",
  version: 2,
  fallback: () => [],
  migrate: (from, data) =>
    from === 1 && Array.isArray(data) ? data.map((w) => (isRecord(w) ? { ...w, inputs: [] } : w)) : undefined,
  validate: (data) =>
    Array.isArray(data)
      ? data
          .map(validateWorkflow)
          .filter((w): w is Workflow => w !== undefined)
          .slice(0, 100)
      : undefined,
};

export function createWorkflowStore(storage: KeyValueStore) {
  return createVersionedStore(storage, workflowsSpec);
}

export { exampleWorkflows } from "./presets";
