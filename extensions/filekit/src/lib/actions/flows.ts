import { Clipboard, open, showHUD, showToast, Toast } from "@raycast/api";
import { basename, dirname } from "node:path";
import { lstat } from "node:fs/promises";
import { conflictHandlers, journalFor } from "../create-flow";
import { createDestinationsStore, pushRecentDestination } from "../destinations";
import { FileKitError } from "../errors";
import { fingerprint } from "../filesystem/stat";
import { copyInto, duplicate, moveInto } from "../filesystem/transfer";
import type { OperationItem, OperationType } from "../operations/types";
import type { Preferences } from "../prefs";
import { runFile } from "../shell/run";
import { raycastStorage } from "../storage/kv";
import { buildCut, createCutStore, pasteCut } from "./cut";
import { findProjectRoot, formatPaths, type PathFormat, readTextContents, relativeBaseLabel } from "./paths";
import { terminalOpenArgs } from "../apps/catalog";
import { resolveCodeEditor, resolveGitClient, resolveImageEditor, resolveTerminal } from "../apps/resolve";

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function itemsLabel(paths: string[]): string {
  return paths.length === 1 ? `“${basename(paths[0])}”` : plural(paths.length, "item");
}

export async function recordOperation(prefs: Preferences, type: OperationType, label: string, items: OperationItem[]) {
  if (items.length === 0) {
    return undefined;
  }
  return journalFor(prefs).record({ type, label, items });
}

async function produced(path: string): Promise<OperationItem | undefined> {
  const print = await fingerprint(path, { tree: true });
  return print ? { path, fingerprint: print } : undefined;
}

export interface BatchFailure {
  path: string;
  reason: string;
}

function failureSuffix(failures: BatchFailure[], skipped: number): string {
  const parts: string[] = [];
  if (skipped > 0) {
    parts.push(`${skipped} skipped`);
  }
  if (failures.length > 0) {
    parts.push(`${failures.length} failed: ${failures[0].reason}`);
  }
  return parts.length > 0 ? ` (${parts.join(", ")})` : "";
}

/** Copies or moves items into `destDir`, records them for Undo, and remembers the destination. */
export async function transferItems(paths: string[], destDir: string, mode: "copy" | "move", prefs: Preferences) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `${mode === "copy" ? "Copying" : "Moving"} ${itemsLabel(paths)}…`,
  });
  const handlers = conflictHandlers(prefs);
  const records: OperationItem[] = [];
  const failures: BatchFailure[] = [];
  let skipped = 0;
  for (const [i, path] of paths.entries()) {
    toast.message = paths.length > 1 ? `${i + 1} of ${paths.length}` : undefined;
    try {
      if (mode === "move" && dirname(path) === destDir) {
        skipped += 1;
        continue;
      }
      const result =
        mode === "copy" ? await copyInto(path, destDir, handlers) : await moveInto(path, destDir, handlers);
      if (result.status === "skipped") {
        skipped += 1;
        continue;
      }
      const item = await produced(result.path);
      if (item) {
        records.push(mode === "move" ? { ...item, originalPath: path } : item);
      }
    } catch (error) {
      failures.push({ path, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  const verb = mode === "copy" ? "Copied" : "Moved";
  await recordOperation(
    prefs,
    mode,
    `${verb} ${itemsLabel(records.map((r) => r.path))} to ${basename(destDir)}`,
    records,
  );
  await createDestinationsStore(raycastStorage).update((d) => pushRecentDestination(d, destDir));
  await toast.hide();
  const title = `${verb} ${plural(records.length, "item")} to ${basename(destDir) || "/"}${failureSuffix(failures, skipped)}`;
  if (failures.length > 0 && records.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: `Couldn't ${mode} ${itemsLabel(paths)}`,
      message: failures[0].reason,
    });
    return;
  }
  await showHUD(title);
}

export async function duplicateItems(paths: string[], prefs: Preferences) {
  const handlers = conflictHandlers(prefs);
  const records: OperationItem[] = [];
  const failures: BatchFailure[] = [];
  for (const path of paths) {
    try {
      const result = await duplicate(path, handlers);
      const item = await produced(result.path);
      if (item) {
        records.push(item);
      }
    } catch (error) {
      failures.push({ path, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  await recordOperation(prefs, "duplicate", `Duplicated ${itemsLabel(paths)}`, records);
  if (records.length === 0 && failures.length > 0) {
    throw new FileKitError("unknown", `Couldn't duplicate ${itemsLabel(paths)}`, failures[0].reason);
  }
  await showHUD(
    `Duplicated ${records.length === 1 ? `as “${basename(records[0].path)}”` : plural(records.length, "item")}${failureSuffix(failures, 0)}`,
  );
}

export async function cutItems(paths: string[]) {
  const cut = await buildCut(paths);
  await createCutStore(raycastStorage).write(cut);
  await showHUD(`Cut ${itemsLabel(paths)}. Run “Paste Here” in the destination folder`);
}

export async function pasteHere(destDir: string, prefs: Preferences) {
  const store = createCutStore(raycastStorage);
  const cut = await store.read();
  if (!cut) {
    await showHUD("Nothing to paste. Cut files with FileKit first");
    return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: `Moving ${plural(cut.items.length, "item")}…` });
  const result = await pasteCut(cut, destDir, conflictHandlers(prefs));
  const moved = result.outcomes.filter((o): o is Extract<typeof o, { result: "moved" }> => o.result === "moved");
  await recordOperation(
    prefs,
    "move",
    `Moved ${plural(moved.length, "item")} to ${basename(destDir)}`,
    moved.map((m) => m.record),
  );
  await store.write(result.remaining.length > 0 ? { ...cut, items: result.remaining } : null);
  await toast.hide();

  const already = result.outcomes.filter((o) => o.result === "already-here").length;
  const problems = result.outcomes.filter((o) => o.result === "failed" || o.result === "skipped");
  if (moved.length === 0 && problems.length > 0) {
    const first = problems[0] as { reason: string };
    await showToast({
      style: Toast.Style.Failure,
      title: "Nothing was moved",
      message: `${first.reason}${result.remaining.length > 0 ? `. ${plural(result.remaining.length, "item")} still cut` : ""}`,
    });
    return;
  }
  let title = `Moved ${plural(moved.length, "item")} to ${basename(destDir)}`;
  if (already > 0) {
    title += `, ${already} already here`;
  }
  if (problems.length > 0) {
    title += `, ${problems.length} not moved (still cut)`;
  }
  await showHUD(title);
}

const FORMAT_LABEL: Record<PathFormat, string> = {
  path: "path",
  quoted: "quoted path",
  name: "name",
  stem: "name",
  parent: "parent folder",
  relative: "relative path",
  tilde: "path",
};

export async function copyPaths(paths: string[], format: PathFormat) {
  const text = await formatPaths(paths, format);
  await Clipboard.copy(text);
  const what = paths.length === 1 ? FORMAT_LABEL[format] : `${paths.length} ${FORMAT_LABEL[format]}s`;
  const preview = paths.length === 1 ? `: ${text.length > 60 ? `${text.slice(0, 57)}…` : text}` : "";
  const base = format === "relative" ? ` (relative to ${await relativeBaseLabel(paths)})` : "";
  await showHUD(`Copied ${what}${preview}${base}`);
}

export async function copyContents(paths: string[]) {
  const text = await readTextContents(paths);
  await Clipboard.copy(text);
  await showHUD(`Copied the contents of ${itemsLabel(paths)}`);
}

async function folderOf(path: string): Promise<string> {
  return (await lstat(path)).isDirectory() ? path : dirname(path);
}

const OPEN = "/usr/bin/open";

/** Opens your terminal at the folder of the first item (the folder itself, or a file's folder). */
export async function openInTerminal(paths: string[], prefs: Preferences) {
  const dir = await folderOf(paths[0]);
  const { app, source } = await resolveTerminal(prefs);
  await runFile(OPEN, terminalOpenArgs(app, dir));
  const hint = source === "default" ? " (set a Terminal in FileKit preferences to change)" : "";
  await showHUD(`Opened ${basename(dir) || "/"} in ${app.name}${hint}`);
}

export async function openInEditor(paths: string[], prefs: Preferences) {
  const { app } = await resolveCodeEditor(prefs);
  if (app) {
    await runFile(OPEN, ["-a", app.path, ...paths]);
    await showHUD(`Opened ${itemsLabel(paths)} in ${app.name}`);
    return;
  }
  for (const path of paths) {
    if ((await lstat(path)).isDirectory()) {
      throw new FileKitError(
        "not-supported",
        "Choose a Code Editor to open folders",
        "FileKit preferences → Code Editor.",
      );
    }
  }
  await runFile(OPEN, ["-t", ...paths]);
  await showHUD(`Opened ${itemsLabel(paths)} in the default text editor`);
}

export async function openInImageEditor(paths: string[], prefs: Preferences) {
  const { app } = await resolveImageEditor(prefs);
  await runFile(OPEN, app ? ["-a", app.path, ...paths] : ["-a", "Preview", ...paths]);
  await showHUD(`Opened ${itemsLabel(paths)} in ${app?.name ?? "Preview"}`);
}

/** Opens the git project that contains the first item in your git client. */
export async function openInGitClient(paths: string[], prefs: Preferences) {
  const root = await findProjectRoot(paths[0]);
  if (!root) {
    throw new FileKitError("not-supported", `${basename(paths[0])} isn't in a git project`);
  }
  const { app } = await resolveGitClient(prefs);
  if (!app) {
    throw new FileKitError("not-supported", "No git client found", "Choose one in FileKit preferences → Git Client.");
  }
  await runFile(OPEN, ["-a", app.path, root]);
  await showHUD(`Opened ${basename(root)} in ${app.name}`);
}

export async function revealItems(paths: string[]) {
  await open(dirname(paths[0]));
}
