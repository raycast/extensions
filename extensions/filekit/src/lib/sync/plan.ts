import { type DiffEntry, MTIME_TOLERANCE_MS, type SideInfo } from "./compare";

export type SyncMode = "update" | "mirror" | "copy-new";
export type ConflictChoice = "skip" | "source" | "keep-both";

export type SyncActionKind = "copy" | "replace" | "remove" | "copy-both" | "skip";

/** One change. `from` and `to` are the roots: "a" (source) or "b" (destination). */
export interface SyncAction {
  kind: SyncActionKind;
  rel: string;
  from: "a" | "b";
  to: "a" | "b";
  isDir: boolean;
  bytes: number;
  reason?: string;
}

export interface PlanOptions {
  mode: SyncMode;
  conflicts?: ConflictChoice;
  /** Relative paths the user chose to leave alone. */
  exclude?: Set<string>;
}

/**
 * One-way plan from source (a) to destination (b):
 * - copy-new: only add what's missing
 * - update: add missing files and replace older ones; never remove anything
 * - mirror: update, and also remove what isn't in the source (moved aside, so it can be undone)
 * A destination file that's newer than the source is a conflict: skipped unless you choose otherwise.
 */
export function planOneWay(entries: DiffEntry[], options: PlanOptions): SyncAction[] {
  const actions: SyncAction[] = [];
  for (const e of entries) {
    const base = { rel: e.rel, from: "a" as const, to: "b" as const, isDir: Boolean((e.source ?? e.dest)?.isDir) };
    if (options.exclude?.has(e.rel)) {
      if (e.status !== "identical") actions.push({ ...base, kind: "skip", bytes: 0, reason: "Excluded" });
      continue;
    }
    switch (e.status) {
      case "identical":
        break;
      case "new":
        actions.push({ ...base, kind: "copy", bytes: e.source?.size ?? 0 });
        break;
      case "modified":
        if (options.mode === "copy-new")
          actions.push({ ...base, kind: "skip", bytes: 0, reason: "Exists in the destination" });
        else actions.push({ ...base, kind: "replace", bytes: e.source?.size ?? 0 });
        break;
      case "dest-newer": {
        const choice = options.conflicts ?? "skip";
        if (options.mode === "copy-new" || choice === "skip")
          actions.push({ ...base, kind: "skip", bytes: 0, reason: "The destination copy is newer" });
        else if (choice === "source") actions.push({ ...base, kind: "replace", bytes: e.source?.size ?? 0 });
        else actions.push({ ...base, kind: "copy-both", bytes: e.source?.size ?? 0 });
        break;
      }
      case "only-dest":
        if (options.mode === "mirror")
          actions.push({ ...base, from: "b", isDir: Boolean(e.dest?.isDir), kind: "remove", bytes: e.dest?.size ?? 0 });
        break;
      case "conflict":
        actions.push({ ...base, kind: "skip", bytes: 0, reason: e.reason ?? "Needs review" });
        break;
    }
  }
  return actions;
}

/** What each side looked like after the last two-way sync. */
export type SyncState = Record<string, { size: number; mtimeMs: number }>;

const same = (x: { size: number; mtimeMs: number }, y: { size: number; mtimeMs: number }) =>
  x.size === y.size && Math.abs(x.mtimeMs - y.mtimeMs) <= MTIME_TOLERANCE_MS;

/**
 * Two-way plan. Changes since the last sync win; a file changed on both sides is a conflict (skipped,
 * or both kept). A file deleted on one side and unchanged on the other is removed (moved aside). A file
 * deleted on one side but changed on the other is copied back, so no edit is lost.
 */
export function planTwoWay(
  a: Map<string, SideInfo>,
  b: Map<string, SideInfo>,
  state: SyncState,
  options: { conflicts?: "skip" | "keep-both"; exclude?: Set<string> } = {},
): SyncAction[] {
  const actions: SyncAction[] = [];
  const rels = [...new Set([...a.keys(), ...b.keys(), ...Object.keys(state)])].sort();
  const withChildren = (m: Map<string, SideInfo>) => {
    const dirs = new Set<string>();
    for (const rel of m.keys()) {
      for (let i = rel.lastIndexOf("/"); i > 0; i = rel.lastIndexOf("/", i - 1)) dirs.add(rel.slice(0, i));
    }
    return dirs;
  };
  const parentsA = withChildren(a);
  const parentsB = withChildren(b);
  for (const rel of rels) {
    if (options.exclude?.has(rel)) continue;
    const x = a.get(rel);
    const y = b.get(rel);
    if (x?.isDir || y?.isDir) {
      // Folders follow their files; an empty new folder is still created.
      if (x?.isDir && !y && !parentsA.has(rel))
        actions.push({ kind: "copy", rel, from: "a", to: "b", isDir: true, bytes: 0 });
      if (y?.isDir && !x && !parentsB.has(rel))
        actions.push({ kind: "copy", rel, from: "b", to: "a", isDir: true, bytes: 0 });
      continue;
    }
    const s = state[rel];
    const changedA = x ? !s || !same(x, s) : false;
    const changedB = y ? !s || !same(y, s) : false;
    if (x && y) {
      if (same(x, y)) continue;
      if (changedA && !changedB)
        actions.push({ kind: "replace", rel, from: "a", to: "b", isDir: false, bytes: x.size });
      else if (changedB && !changedA)
        actions.push({ kind: "replace", rel, from: "b", to: "a", isDir: false, bytes: y.size });
      else if (options.conflicts === "keep-both") {
        actions.push({ kind: "copy-both", rel, from: "a", to: "b", isDir: false, bytes: x.size });
        actions.push({ kind: "copy-both", rel, from: "b", to: "a", isDir: false, bytes: y.size });
      } else
        actions.push({
          kind: "skip",
          rel,
          from: "a",
          to: "b",
          isDir: false,
          bytes: 0,
          reason: "Changed on both sides",
        });
    } else if (x && !y) {
      if (s && !changedA)
        actions.push({
          kind: "remove",
          rel,
          from: "a",
          to: "a",
          isDir: false,
          bytes: x.size,
          reason: "Deleted on the other side",
        });
      else actions.push({ kind: "copy", rel, from: "a", to: "b", isDir: false, bytes: x.size });
    } else if (y && !x) {
      if (s && !changedB)
        actions.push({
          kind: "remove",
          rel,
          from: "b",
          to: "b",
          isDir: false,
          bytes: y.size,
          reason: "Deleted on the other side",
        });
      else actions.push({ kind: "copy", rel, from: "b", to: "a", isDir: false, bytes: y.size });
    }
  }
  return actions;
}

export function summarizeActions(actions: SyncAction[]) {
  const count = (k: SyncActionKind) => actions.filter((a) => a.kind === k).length;
  return {
    copy: count("copy"),
    replace: count("replace"),
    remove: count("remove"),
    both: count("copy-both"),
    skip: count("skip"),
    bytes: actions.filter((a) => a.kind !== "skip" && a.kind !== "remove").reduce((n, a) => n + a.bytes, 0),
  };
}

/** The state to remember after a two-way sync: every file now present on both sides with equal size and date. */
export function stateFrom(a: Map<string, SideInfo>, b: Map<string, SideInfo>): SyncState {
  const out: SyncState = {};
  for (const [rel, x] of a) {
    const y = b.get(rel);
    if (!x.isDir && y && !y.isDir && same(x, y)) out[rel] = { size: x.size, mtimeMs: x.mtimeMs };
  }
  return out;
}
