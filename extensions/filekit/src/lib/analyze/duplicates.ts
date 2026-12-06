import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { hashFile } from "../filesystem/stat";
import { mapLimit } from "../scan/limit";
import { type ScanEntry, walk, type WalkOptions, type WalkStats } from "../scan/walk";

export interface DuplicateGroup {
  hash: string;
  size: number;
  files: ScanEntry[];
  /** Bytes that removing all but one copy would free. */
  wasted: number;
}

export interface DuplicateOptions extends WalkOptions {
  /** Files smaller than this are ignored (default 1 byte, so empty files never match). */
  minBytes?: number;
  onPhase?: (phase: "scanning" | "comparing" | "hashing", done: number, total: number) => void;
}

const EDGE = 64 * 1024;

/** First and last 64 KB of a file: cheap, and enough to tell most same-size files apart. */
export async function partialHash(path: string, size: number): Promise<string> {
  const h = createHash("sha256");
  const handle = await open(path, "r");
  try {
    const head = Buffer.alloc(Math.min(EDGE, size));
    await handle.read(head, 0, head.length, 0);
    h.update(head);
    if (size > EDGE * 2) {
      const tail = Buffer.alloc(EDGE);
      await handle.read(tail, 0, EDGE, size - EDGE);
      h.update(tail);
    }
  } finally {
    await handle.close();
  }
  return h.digest("hex");
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

/**
 * Finds files with identical contents: same size → same first/last 64 KB → same SHA-256.
 * Hard links to one file are the same file, not duplicates, so only one of them is kept.
 * Symlinks and packages are ignored.
 */
export async function findDuplicates(
  root: string,
  options: DuplicateOptions = {},
): Promise<{ groups: DuplicateGroup[]; stats: WalkStats }> {
  const stats: WalkStats = { count: 0, truncated: false, unreadable: [] };
  const minBytes = Math.max(1, options.minBytes ?? 1);
  const files: ScanEntry[] = [];
  const inodes = new Set<string>();
  for await (const e of walk(root, { ...options, onProgress: (n) => options.onPhase?.("scanning", n, 0) }, stats)) {
    if (e.isDir || e.isLink || e.size < minBytes) continue;
    const key = `${e.dev}:${e.ino}`;
    if (inodes.has(key)) continue;
    inodes.add(key);
    files.push(e);
  }

  const sameSize = [...groupBy(files, (f) => String(f.size)).values()].filter((g) => g.length > 1).flat();
  options.onPhase?.("comparing", 0, sameSize.length);
  // Small reads are cheap to overlap; 8 at a time keeps the disk busy without flooding it.
  const partial = await mapLimit(sameSize, 8, (f) => partialHash(f.path, f.size).catch(() => ""), options.signal);
  const partialByPath = new Map(sameSize.map((f, i) => [f.path, partial[i]]));
  const candidates = [
    ...groupBy(
      sameSize.map((f, i) => ({ f, k: partial[i] })),
      (x) => `${x.f.size}:${x.k}`,
    ).values(),
  ]
    .filter((g) => g.length > 1 && g[0].k !== "")
    .flat()
    .map((x) => x.f);

  let hashed = 0;
  options.onPhase?.("hashing", 0, candidates.length);
  const full = await mapLimit(
    candidates,
    4,
    async (f) => {
      // Files up to EDGE bytes were hashed completely by the partial pass; only larger ones need a full read.
      const digest =
        f.size <= EDGE
          ? `small:${partialByPath.get(f.path) ?? ""}`
          : await hashFile(f.path, "sha256", options.signal).catch(() => "");
      hashed += 1;
      options.onPhase?.("hashing", hashed, candidates.length);
      return digest;
    },
    options.signal,
  );
  const groups = [
    ...groupBy(
      candidates.map((f, i) => ({ f, h: full[i] })),
      (x) => x.h,
    ).entries(),
  ]
    .filter(([h, g]) => h !== "" && g.length > 1)
    .map(([hash, g]) => ({ hash, size: g[0].f.size, files: g.map((x) => x.f), wasted: g[0].f.size * (g.length - 1) }))
    .sort((a, b) => b.wasted - a.wasted);
  return { groups, stats };
}

export type KeeperRule = "oldest" | "newest" | "shortest-path" | "preferred-folder";

/** Picks which copy to keep. The others are the ones offered for removal. */
export function chooseKeeper(group: DuplicateGroup, rule: KeeperRule, preferredFolders: string[] = []): ScanEntry {
  const files = [...group.files];
  switch (rule) {
    case "newest":
      return files.sort((a, b) => b.mtimeMs - a.mtimeMs)[0];
    case "shortest-path":
      return files.sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path))[0];
    case "preferred-folder": {
      const hit = files.find((f) => preferredFolders.some((p) => f.path.startsWith(`${p}/`)));
      return hit ?? files.sort((a, b) => a.birthtimeMs - b.birthtimeMs)[0];
    }
    default:
      return files.sort((a, b) => a.birthtimeMs - b.birthtimeMs || a.mtimeMs - b.mtimeMs)[0];
  }
}
