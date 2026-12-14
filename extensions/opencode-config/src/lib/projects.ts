import fs from "node:fs/promises";
import path from "node:path";
import { expandHome } from "./paths";

/**
 * The list of projects shown in the extension: folders the user added by hand, folders found by
 * scanning the "Project Roots" preference, and folders the user has run OpenCode in. Users can
 * hide the ones they didn't add.
 */

export interface ProjectList {
  pinned: string[];
  hidden: string[];
}

export interface ProjectEntry {
  dir: string;
  source: "pinned" | "discovered" | "recent";
  /** OpenCode sessions started in this folder, when known. */
  sessions?: number;
  /** Last OpenCode activity in this folder, in milliseconds since the epoch. */
  lastUsed?: number;
}

export const EMPTY_PROJECT_LIST: ProjectList = { pinned: [], hidden: [] };

export function parseRoots(value: string | undefined, home?: string): string[] {
  if (!value) return [];
  return [
    ...new Set(
      value
        .split(/[,\n]/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => path.resolve(expandHome(p, home))),
    ),
  ];
}

const SKIP_DIRS = new Set(["node_modules", "dist", "build", "vendor", "target", "Library"]);

async function isFile(p: string) {
  return fs.stat(p).then(
    (s) => s.isFile(),
    () => false,
  );
}

async function isDir(p: string) {
  return fs.stat(p).then(
    (s) => s.isDirectory(),
    () => false,
  );
}

/** True when a folder has an OpenCode project config (`opencode.json(c)` or `.opencode/`). */
export async function hasOpenCodeConfig(dir: string): Promise<boolean> {
  const checks = await Promise.all([
    isFile(path.join(dir, "opencode.json")),
    isFile(path.join(dir, "opencode.jsonc")),
    isDir(path.join(dir, ".opencode")),
  ]);
  return checks.some(Boolean);
}

/**
 * Find folders with OpenCode config below the given roots, breadth-first, up to `maxDepth`
 * levels deep. Hidden folders and dependency folders are skipped. Stops after `limit` results.
 */
export async function scanForProjects(roots: string[], maxDepth = 3, limit = 300): Promise<string[]> {
  const found = new Set<string>();
  let queue = roots.map((dir) => ({ dir, depth: 0 }));
  while (queue.length > 0 && found.size < limit) {
    const next: typeof queue = [];
    await Promise.all(
      queue.map(async ({ dir, depth }) => {
        if (await hasOpenCodeConfig(dir)) found.add(dir);
        if (depth >= maxDepth) return;
        let entries: import("node:fs").Dirent[];
        try {
          entries = await fs.readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          if (!entry.isDirectory() || entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
          next.push({ dir: path.join(dir, entry.name), depth: depth + 1 });
        }
      }),
    );
    queue = next;
  }
  return [...found].slice(0, limit);
}

/**
 * Pinned, discovered and recently used projects, de-duplicated, hidden ones removed. The most
 * recently used come first, then the rest by folder name.
 */
export function combineProjects(
  list: ProjectList,
  discovered: string[],
  recent: { dir: string; sessions: number; lastUsed: number }[] = [],
): ProjectEntry[] {
  const hidden = new Set(list.hidden);
  const entries = new Map<string, ProjectEntry>();
  for (const dir of list.pinned) entries.set(dir, { dir, source: "pinned" });
  for (const dir of discovered) {
    if (!entries.has(dir) && !hidden.has(dir)) entries.set(dir, { dir, source: "discovered" });
  }
  for (const { dir, sessions, lastUsed } of recent) {
    const entry = entries.get(dir);
    if (entry) entries.set(dir, { ...entry, sessions, lastUsed });
    else if (!hidden.has(dir)) entries.set(dir, { dir, source: "recent", sessions, lastUsed });
  }
  return [...entries.values()].sort(
    (a, b) =>
      (b.lastUsed ?? 0) - (a.lastUsed ?? 0) ||
      path.basename(a.dir).localeCompare(path.basename(b.dir)) ||
      a.dir.localeCompare(b.dir),
  );
}

export function pinProject(list: ProjectList, dir: string): ProjectList {
  const resolved = path.resolve(dir);
  return {
    pinned: list.pinned.includes(resolved) ? list.pinned : [...list.pinned, resolved],
    hidden: list.hidden.filter((d) => d !== resolved),
  };
}

/** Remove a project from the list. Discovered projects are hidden so a rescan doesn't bring them back. */
export function removeProject(list: ProjectList, dir: string): ProjectList {
  return {
    pinned: list.pinned.filter((d) => d !== dir),
    hidden: list.hidden.includes(dir) ? list.hidden : [...list.hidden, dir],
  };
}

export interface FolderItem {
  name: string;
  path: string;
  /** The folder has `opencode.json(c)` or `.opencode/`. */
  hasConfig: boolean;
}

/**
 * The folders directly inside `dir`, for browsing to a project. Hidden folders are left out
 * unless asked for, like in Finder; so is `~/Library`. Symlinks to folders are included.
 */
export async function listFolders(dir: string, options: { showHidden?: boolean; home?: string } = {}) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const candidates = entries.filter((entry) => {
    if (!options.showHidden && entry.name.startsWith(".")) return false;
    if (!options.showHidden && options.home && dir === options.home && entry.name === "Library") return false;
    return entry.isDirectory() || entry.isSymbolicLink();
  });
  const folders = await Promise.all(
    candidates.map(async (entry): Promise<FolderItem | undefined> => {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink() && !(await isDir(full))) return undefined;
      return { name: entry.name, path: full, hasConfig: await hasOpenCodeConfig(full) };
    }),
  );
  return folders
    .filter((f): f is FolderItem => Boolean(f))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
}
