import { lstat, opendir } from "node:fs/promises";
import { join } from "node:path";
import { FileKitError } from "../errors";
import { IGNORABLE_NAMES } from "../filesystem/stat";

export interface ScanEntry {
  path: string;
  /** Path relative to the scan root, with "/" separators. */
  rel: string;
  name: string;
  depth: number;
  isDir: boolean;
  isLink: boolean;
  /** A macOS package such as an .app: treated as one item, never entered. */
  isBundle: boolean;
  size: number;
  mtimeMs: number;
  birthtimeMs: number;
  dev: number;
  ino: number;
  nlink: number;
}

export interface WalkOptions {
  /** 0 = only the root's direct children. Default unlimited. */
  maxDepth?: number;
  /** Stop after this many entries; `stats.truncated` tells you it happened. */
  maxEntries?: number;
  includeHidden?: boolean;
  /** Folder names never entered (still yielded). */
  skipDirs?: ReadonlySet<string>;
  signal?: AbortSignal;
  /** Called at most every 100 ms with the number of entries seen. */
  onProgress?: (count: number) => void;
}

export interface WalkStats {
  count: number;
  truncated: boolean;
  /** Folders that couldn't be read (permissions). */
  unreadable: string[];
}

const BUNDLE =
  /\.(app|bundle|framework|plugin|kext|photoslibrary|musiclibrary|tvlibrary|fcpbundle|logicx|band|rtfd|pages|numbers|key|xcodeproj|xcworkspace|playground)$/i;

export const DEFAULT_MAX_ENTRIES = 200_000;

/**
 * Streams a folder tree depth-first. Symlinks are reported but never followed, packages are leaves,
 * and Finder's .DS_Store files are skipped. Unreadable folders are listed in `stats.unreadable`.
 */
export async function* walk(
  root: string,
  options: WalkOptions = {},
  stats: WalkStats = { count: 0, truncated: false, unreadable: [] },
): AsyncGenerator<ScanEntry> {
  const maxDepth = options.maxDepth ?? Number.POSITIVE_INFINITY;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  let lastProgress = 0;
  const stack: { dir: string; rel: string; depth: number }[] = [{ dir: root, rel: "", depth: 0 }];

  while (stack.length > 0) {
    const { dir, rel, depth } = stack.pop() as { dir: string; rel: string; depth: number };
    let handle;
    try {
      handle = await opendir(dir, { bufferSize: 128 });
    } catch {
      stats.unreadable.push(dir);
      continue;
    }
    const subdirs: { dir: string; rel: string; depth: number }[] = [];
    for await (const dirent of handle) {
      if (options.signal?.aborted) {
        throw new FileKitError("aborted", "Cancelled");
      }
      const name = dirent.name;
      if (IGNORABLE_NAMES.has(name) || (!options.includeHidden && name.startsWith("."))) continue;
      const path = join(dir, name);
      let info;
      try {
        info = await lstat(path);
      } catch {
        continue;
      }
      const isLink = info.isSymbolicLink();
      const isBundle = info.isDirectory() && BUNDLE.test(name);
      const entry: ScanEntry = {
        path,
        rel: rel ? `${rel}/${name}` : name,
        name,
        depth,
        isDir: info.isDirectory(),
        isLink,
        isBundle,
        size: info.size,
        mtimeMs: info.mtimeMs,
        birthtimeMs: info.birthtimeMs,
        dev: info.dev,
        ino: info.ino,
        nlink: info.nlink,
      };
      stats.count += 1;
      if (stats.count > maxEntries) {
        stats.truncated = true;
        stats.count = maxEntries;
        return;
      }
      const now = Date.now();
      if (options.onProgress && now - lastProgress > 100) {
        lastProgress = now;
        options.onProgress(stats.count);
      }
      yield entry;
      if (entry.isDir && !isBundle && !isLink && depth < maxDepth && !options.skipDirs?.has(name)) {
        subdirs.push({ dir: path, rel: entry.rel, depth: depth + 1 });
      }
    }
    // Keep a natural top-down order: push in reverse so the first child is visited first.
    for (let i = subdirs.length - 1; i >= 0; i -= 1) stack.push(subdirs[i]);
  }
  options.onProgress?.(stats.count);
}

/** Collects a whole walk into memory (fine for result lists up to the entry limit). */
export async function scanAll(
  root: string,
  options: WalkOptions = {},
): Promise<{ entries: ScanEntry[]; stats: WalkStats }> {
  const stats: WalkStats = { count: 0, truncated: false, unreadable: [] };
  const entries: ScanEntry[] = [];
  for await (const entry of walk(root, options, stats)) entries.push(entry);
  return { entries, stats };
}

/** Total size of a bundle (an .app is a folder on disk). Symlinks inside aren't followed. */
export async function bundleSize(path: string, signal?: AbortSignal): Promise<number> {
  let total = 0;
  for await (const e of walk(path, { includeHidden: true, signal, maxEntries: 500_000 })) {
    if (!e.isDir) total += e.size;
  }
  return total;
}

/** Tracks dev:ino pairs so hard-linked files are only counted once. */
export class LinkTracker {
  private readonly seen = new Set<string>();
  /** True the first time this file is seen. */
  first(entry: Pick<ScanEntry, "dev" | "ino" | "nlink">): boolean {
    if (entry.nlink <= 1) return true;
    const key = `${entry.dev}:${entry.ino}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    return true;
  }
}
