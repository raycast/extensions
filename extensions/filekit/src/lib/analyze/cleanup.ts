import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { hashFile, IGNORABLE_NAMES, treeDigest } from "../filesystem/stat";
import { runFile } from "../shell/run";
import { LinkTracker, type ScanEntry, walk, type WalkOptions, type WalkStats } from "../scan/walk";

export interface CleanupResult {
  entries: ScanEntry[];
  stats: WalkStats;
}

/** Files at least `minBytes` large, largest first. */
export async function findLargeFiles(
  root: string,
  minBytes: number,
  options: WalkOptions = {},
  limit = 500,
): Promise<CleanupResult> {
  const stats: WalkStats = { count: 0, truncated: false, unreadable: [] };
  const links = new LinkTracker();
  const found: ScanEntry[] = [];
  for await (const e of walk(root, options, stats)) {
    if (e.isDir || e.isLink || e.size < minBytes || !links.first(e)) continue;
    found.push(e);
  }
  return { entries: found.sort((a, b) => b.size - a.size).slice(0, limit), stats };
}

/** Files not modified for `days` days, oldest first. */
export async function findOldFiles(
  root: string,
  days: number,
  options: WalkOptions = {},
  limit = 500,
  now = Date.now(),
): Promise<CleanupResult> {
  const cutoff = now - days * 86_400_000;
  const stats: WalkStats = { count: 0, truncated: false, unreadable: [] };
  const found: ScanEntry[] = [];
  for await (const e of walk(root, options, stats)) {
    if (e.isDir || e.isLink || e.mtimeMs > cutoff) continue;
    found.push(e);
  }
  return { entries: found.sort((a, b) => a.mtimeMs - b.mtimeMs).slice(0, limit), stats };
}

/**
 * Folders that contain nothing but Finder's .DS_Store files, including folders whose only
 * contents are other empty folders. The root itself is never reported. Deepest first.
 */
export async function findEmptyFolders(root: string, options: WalkOptions = {}): Promise<CleanupResult> {
  const stats: WalkStats = { count: 0, truncated: false, unreadable: [] };
  const dirs: ScanEntry[] = [];
  for await (const e of walk(root, { ...options, includeHidden: true }, stats)) {
    if (e.isDir && !e.isBundle && !e.isLink) dirs.push(e);
  }
  const empty = new Set<string>();
  for (const d of [...dirs].sort((a, b) => b.depth - a.depth)) {
    let names: string[];
    try {
      names = await readdir(d.path);
    } catch {
      continue;
    }
    if (names.every((n) => IGNORABLE_NAMES.has(n) || empty.has(join(d.path, n)))) empty.add(d.path);
  }
  // Report only the outermost empty folder of each empty subtree.
  const outer = dirs.filter((d) => empty.has(d.path) && !empty.has(join(d.path, "..")));
  return { entries: outer.sort((a, b) => b.depth - a.depth), stats };
}

/** "Last opened" dates from Spotlight, for up to 200 files at a time. Missing values are left out. */
export async function lastUsedDates(paths: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  for (let i = 0; i < paths.length; i += 200) {
    const chunk = paths.slice(i, i + 200);
    try {
      const { stdout } = await runFile("/usr/bin/mdls", ["-raw", "-name", "kMDItemLastUsedDate", ...chunk], {
        timeoutMs: 15_000,
      });
      const values = stdout.split("\0");
      chunk.forEach((p, j) => {
        const v = values[j]?.trim();
        if (v && v !== "(null)") {
          const t = Date.parse(v.replace(" +0000", "Z").replace(" ", "T"));
          if (Number.isFinite(t)) result.set(p, t);
        }
      });
    } catch {
      // Spotlight may be off for this volume; dates simply stay unknown.
    }
  }
  return result;
}

/** Symbolic links whose target is missing. */
export async function findBrokenLinks(root: string, options: WalkOptions = {}): Promise<CleanupResult> {
  const stats: WalkStats = { count: 0, truncated: false, unreadable: [] };
  const found: ScanEntry[] = [];
  for await (const e of walk(root, options, stats)) {
    if (e.isLink && !(await stat(e.path).catch(() => undefined))) found.push(e);
  }
  return { entries: found, stats };
}

/**
 * Folders with exactly the same contents (names, sizes and bytes), largest first. Each group lists
 * the folders; nested matches inside a matching folder are left out.
 */
export async function findIdenticalFolders(
  root: string,
  options: WalkOptions = {},
): Promise<{ groups: ScanEntry[][]; stats: WalkStats }> {
  const stats: WalkStats = { count: 0, truncated: false, unreadable: [] };
  const folders: ScanEntry[] = [];
  const sizes = new Map<string, number>();
  for await (const e of walk(root, options, stats)) {
    if (e.isDir && !e.isBundle) folders.push(e);
    else if (!e.isDir) {
      // Credit the file's size to each ancestor folder under the root.
      let dir = e.path.slice(0, e.path.lastIndexOf("/"));
      while (dir.length > root.length) {
        sizes.set(dir, (sizes.get(dir) ?? 0) + e.size);
        dir = dir.slice(0, dir.lastIndexOf("/"));
      }
    }
  }
  // Only folders that share a total size with another one need hashing.
  const bySize = new Map<number, ScanEntry[]>();
  for (const f of folders) {
    const size = sizes.get(f.path) ?? 0;
    if (size === 0) continue;
    bySize.set(size, [...(bySize.get(size) ?? []), f]);
  }
  const byDigest = new Map<string, ScanEntry[]>();
  for (const [, group] of bySize) {
    if (group.length < 2) continue;
    for (const f of group) {
      // Names and sizes first (cheap); file contents only for folders that still look alike.
      const shape = await treeDigest(f.path, { mtimes: false, limit: 20_000 }).catch(() => undefined);
      if (shape) byDigest.set(shape, [...(byDigest.get(shape) ?? []), { ...f, size: sizes.get(f.path) ?? 0 }]);
    }
  }
  const groups: ScanEntry[][] = [];
  for (const candidates of byDigest.values()) {
    if (candidates.length < 2) continue;
    const byContent = new Map<string, ScanEntry[]>();
    for (const f of candidates) {
      const digest = await contentDigest(f.path, options.signal).catch(() => undefined);
      if (digest) byContent.set(digest, [...(byContent.get(digest) ?? []), f]);
    }
    for (const g of byContent.values()) if (g.length > 1) groups.push(g);
  }
  // Drop groups whose folders all sit inside another reported folder.
  const reported = groups.flat().map((f) => f.path);
  const top = groups.filter((g) => !g.every((f) => reported.some((r) => r !== f.path && f.path.startsWith(`${r}/`))));
  return { groups: top.sort((a, b) => b[0].size - a[0].size), stats };
}

/** SHA-256 over every file's relative path and contents, in sorted order. */
async function contentDigest(root: string, signal?: AbortSignal): Promise<string> {
  const files: string[] = [];
  for await (const e of walk(root, { includeHidden: true, signal })) if (!e.isDir) files.push(e.rel);
  files.sort();
  const h = createHash("sha256");
  for (const rel of files) h.update(`${rel}\0${await hashFile(join(root, rel), "sha256", signal)}\n`);
  return h.digest("hex");
}
