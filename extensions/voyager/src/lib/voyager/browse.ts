import { join, resolve } from "node:path";
import type { EntryKind, FolderEntry } from "./protocol.ts";

export type BrowseActionId =
  "push" | "open_in_voyager" | "open_pinned_tab" | "copy_path" | "copy_title" | "reveal" | "open_system" | "details";

export type BrowseShortcut = "cmd+o" | "cmd+shift+c" | "cmd+shift+f" | "cmd+return" | "cmd+i";

export type PlannedAction = { id: BrowseActionId; shortcut?: BrowseShortcut };

export type BrowseRow = {
  kind: EntryKind | "pinned";
  hasPath: boolean;
  hasBrowseTarget?: boolean;
};

/**
 * Per-row action panel order. The first action is ⏎.
 * Folders use push as ⏎; files and packages make Open in Voyager both ⏎ and ⌘O.
 */
export function planRowActions(row: BrowseRow): PlannedAction[] {
  const reveal: PlannedAction = { id: "reveal", shortcut: "cmd+shift+f" };
  if (row.kind === "pinned") {
    const actions: PlannedAction[] = [
      { id: "open_pinned_tab", shortcut: "cmd+o" },
      { id: "copy_title", shortcut: "cmd+shift+c" },
    ];
    if (row.hasPath) actions.push(reveal, { id: "copy_path" });
    return actions;
  }
  const open: PlannedAction = { id: "open_in_voyager", shortcut: "cmd+o" };
  if (!row.hasPath) return row.hasBrowseTarget ? [{ id: "push" }, open] : [open];
  const copy: PlannedAction = { id: "copy_path", shortcut: "cmd+shift+c" };
  const details: PlannedAction = { id: "details", shortcut: "cmd+i" };
  if (row.kind === "folder") return [{ id: "push" }, open, copy, reveal, details];
  const system: PlannedAction = { id: "open_system", shortcut: "cmd+return" };
  return [open, system, copy, reveal, details];
}

/** Files and packages open their parent folder and get selected; folders open as-is. */
export function needsReveal(kind: EntryKind): boolean {
  return kind !== "folder";
}

/** Narrows by name only, case-insensitively. A blank query returns everything. */
export function filterEntries<T extends FolderEntry>(entries: readonly T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...entries];
  return entries.filter((entry) => entry.name.toLowerCase().includes(needle));
}

/** Shortens paths under the home folder to ~ for display in the title. */
export function displayPath(path: string, homeDir: string): string {
  if (path === homeDir) return "~";
  return path.startsWith(`${homeDir}/`) ? `~${path.slice(homeDir.length)}` : path;
}

/** The current bridge exposes the user's Trash as a regular folder, so identify it by path. */
export function trashLocation(path: string, homeDir: string): "root" | "contents" | undefined {
  const root = join(homeDir, ".Trash");
  const folder = resolve(path);
  if (folder === root) return "root";
  return folder.startsWith(`${root}/`) ? "contents" : undefined;
}

/** Parses a modified timestamp. Strings are ISO 8601; numbers are seconds or milliseconds. */
export function parseModifiedAt(value: string | number | undefined): Date | undefined {
  if (value === undefined) return undefined;
  const date = new Date(typeof value === "number" && value < 1e11 ? value * 1000 : value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Appends the next page. */
export function appendPage<T>(current: readonly T[], next: readonly T[]): T[] {
  return [...current, ...next];
}
