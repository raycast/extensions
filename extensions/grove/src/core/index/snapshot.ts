import * as fs from "node:fs";
import * as path from "node:path";
import { GitLocation } from "../git/location";
import { pathKey } from "../paths";
import { ItemKind } from "../scanner";

/** Where an item came from: a catalog scan, or Visual Studio's recent list (Windows). */
export type ItemSource = "catalog" | "vsRecent";

export interface IndexedItem {
  path: string;
  kind: ItemKind;
  mtimeMs: number;
  /** The worktree root the item lives in; missing outside git. */
  worktreeRoot?: string;
  /** The catalog entry that found it; -1 for Visual Studio's recent list. */
  entryIndex: number;
  source: ItemSource;
}

/** Modification times of a worktree's HEAD (branch switches) and git index (content changes). */
export interface WorktreeStamp {
  root: string;
  entryIndex: number;
  headMs: number;
  indexMs: number;
}

/**
 * Modification time of a folder whose change means work: a catalog folder (new or removed
 * folders inside it → full rescan) or a repo's `<commonDir>/worktrees` (worktrees added or removed).
 */
export interface FolderStamp {
  path: string;
  mtimeMs: number;
  /** Set for a repo's worktrees folder; missing for a catalog folder. */
  commonDir?: string;
}

/** Everything Grove knows after a scan. Plain data, so it is stored as JSON as is. */
export interface IndexSnapshot {
  items: IndexedItem[];
  /** Git locations by {@link pathKey} of their worktree root. */
  locations: Record<string, GitLocation>;
  worktrees: WorktreeStamp[];
  folders: FolderStamp[];
  /** When it was built or last updated (ms since the epoch); 0 for the empty snapshot. */
  builtMs: number;
  /** When the last full scan behind it ran; missing in indexes saved before this was kept. */
  fullScanMs?: number;
  /** Which config it was built with (see computeFingerprint). */
  configFingerprint: string;
}

/** When the last full scan behind `snapshot` ran. */
export function lastFullScan(snapshot: IndexSnapshot): number {
  return snapshot.fullScanMs ?? snapshot.builtMs;
}

export function emptySnapshot(): IndexSnapshot {
  return { items: [], locations: {}, worktrees: [], folders: [], builtMs: 0, configFingerprint: "" };
}

export function isEmptySnapshot(snapshot: IndexSnapshot): boolean {
  return snapshot.builtMs === 0;
}

export function locationOf(snapshot: IndexSnapshot, item: Pick<IndexedItem, "worktreeRoot">): GitLocation | undefined {
  return item.worktreeRoot === undefined ? undefined : snapshot.locations[pathKey(item.worktreeRoot)];
}

export function itemName(item: Pick<IndexedItem, "path">): string {
  return path.basename(item.path);
}

/** The folder of a file, or a folder item itself. */
export function itemFolder(item: Pick<IndexedItem, "path" | "kind">): string {
  return item.kind === "folder" ? item.path : path.dirname(item.path);
}

/** Modification time of a file or folder in ms, or 0 when it does not exist. */
export function writeTime(p: string): number {
  try {
    return fs.statSync(p, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  } catch {
    return 0;
  }
}
