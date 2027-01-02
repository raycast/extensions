import { environment, open, showHUD } from "@raycast/api";
import { basename, dirname, join } from "node:path";
import { editorLineUrl } from "../apps/catalog";
import { resolveCodeEditor } from "../apps/resolve";
import { conflictHandlers } from "../create-flow";
import { pruneBackups, replaceContents } from "../dev/replace";
import { createFile } from "../filesystem/create";
import { fingerprint } from "../filesystem/stat";
import type { OperationItem } from "../operations/types";
import type { Preferences } from "../prefs";
import { runFile } from "../shell/run";
import { itemsLabel, plural, recordOperation } from "./flows";

export function backupRoot(): string {
  return join(environment.supportPath, "backups");
}

/** Rewrites files in place. Originals are kept so Undo can restore them (for 30 days). */
export async function applyEdits(
  edits: { path: string; contents: Buffer | string }[],
  label: string,
  prefs: Preferences,
) {
  const root = backupRoot();
  await pruneBackups(root).catch(() => undefined);
  const items: OperationItem[] = [];
  for (const e of edits) {
    const { backupPath } = await replaceContents(e.path, e.contents, root);
    const print = await fingerprint(e.path);
    if (print) items.push({ path: e.path, fingerprint: print, backupPath });
  }
  await recordOperation(prefs, "edit", label, items);
  await showHUD(`${label}: ${itemsLabel(edits.map((e) => e.path))}. Undo restores the original`);
}

/** Saves output next to the source under a free name and records it for Undo. */
export async function saveNextTo(
  source: string,
  name: string,
  contents: Buffer | string,
  prefs: Preferences,
  label?: string,
) {
  const result = await createFile(
    { dir: dirname(source), name, content: typeof contents === "string" ? contents : new Uint8Array(contents) },
    conflictHandlers(prefs),
  );
  if (result.status === "skipped") {
    await showHUD(`Skipped: “${name}” already exists`);
    return undefined;
  }
  const print = await fingerprint(result.path);
  if (print)
    await recordOperation(prefs, "create-file", label ?? `Created ${basename(result.path)}`, [
      { path: result.path, fingerprint: print },
    ]);
  await showHUD(`Saved “${basename(result.path)}”`);
  return result.path;
}

export async function saveManyNextTo(
  source: string,
  files: { name: string; contents: string }[],
  prefs: Preferences,
  label: string,
) {
  const items: OperationItem[] = [];
  for (const f of files) {
    const result = await createFile(
      { dir: dirname(source), name: f.name, content: f.contents },
      { ...conflictHandlers(prefs), policy: "keep-both" },
    );
    const print = await fingerprint(result.path);
    if (print) items.push({ path: result.path, fingerprint: print });
  }
  await recordOperation(prefs, "create-file", label, items);
  await showHUD(`${label}: ${plural(items.length, "file")}`);
}

/** Opens a file in the code editor at a line (VS Code, Cursor, Zed, Windsurf, VSCodium), or just opens it. */
export async function openAtLine(path: string, line: number, column: number, prefs: Preferences) {
  const { app } = await resolveCodeEditor(prefs);
  const url = editorLineUrl(app?.bundleId, path, line, column);
  if (url) {
    await open(url);
    return;
  }
  if (app) await runFile("/usr/bin/open", ["-a", app.path, path]);
  else await runFile("/usr/bin/open", ["-t", path]);
}
