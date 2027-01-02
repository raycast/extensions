import { stat } from "node:fs/promises";
import { join } from "node:path";
import { IgnoreMatcher } from "../dev/ignore";
import { FileKitError } from "../errors";
import { hashFile } from "../filesystem/stat";
import { mapLimit } from "../scan/limit";
import { walk } from "../scan/walk";

/** Folder FileKit keeps replaced and removed items in, inside the folder being changed. */
export const VERSIONS_DIR = ".FileKit Versions";
/** Modification times closer than this are equal (FAT/exFAT and SMB shares round to 2 s). */
export const MTIME_TOLERANCE_MS = 2000;

export const DEFAULT_IGNORE = [
  ".DS_Store",
  ".Spotlight-V100",
  ".Trashes",
  ".fseventsd",
  ".TemporaryItems",
  "Thumbs.db",
  "desktop.ini",
];

export interface SideInfo {
  size: number;
  mtimeMs: number;
  isDir: boolean;
  /** For folders: number of files inside and their total size. */
  files?: number;
}

export type DiffStatus = "identical" | "new" | "modified" | "dest-newer" | "only-dest" | "conflict";

export interface DiffEntry {
  rel: string;
  status: DiffStatus;
  source?: SideInfo;
  dest?: SideInfo;
  reason?: string;
}

export interface CompareOptions {
  method?: "quick" | "checksum";
  ignore?: string[];
  includeHidden?: boolean;
  signal?: AbortSignal;
  onProgress?: (count: number) => void;
}

export interface TreeListing {
  items: Map<string, SideInfo>;
  links: number;
}

/** Every file and folder under root, by relative path. Symlinks are counted and skipped. */
export async function listTree(root: string, options: CompareOptions = {}): Promise<TreeListing> {
  const info = await stat(root).catch(() => undefined);
  if (!info?.isDirectory())
    throw new FileKitError(
      "folder-missing",
      `${root} isn't available`,
      "If it's on an external drive or a server, connect it first.",
    );
  const matcher = new IgnoreMatcher([...DEFAULT_IGNORE, ...(options.ignore ?? [])], false);
  const items = new Map<string, SideInfo>();
  const ignoredDirs: string[] = [];
  let links = 0;
  for await (const e of walk(root, {
    includeHidden: options.includeHidden ?? true,
    signal: options.signal,
    onProgress: options.onProgress,
  })) {
    if (e.rel === VERSIONS_DIR || e.rel.startsWith(`${VERSIONS_DIR}/`) || e.name.startsWith(".filekit-")) continue;
    if (ignoredDirs.some((d) => e.rel.startsWith(`${d}/`))) continue;
    if (matcher.ignores(e.rel, e.isDir && !e.isBundle)) {
      if (e.isDir) ignoredDirs.push(e.rel);
      continue;
    }
    if (e.isLink) {
      links += 1;
      continue;
    }
    // Packages (.app, .key…) are compared as a whole by their total size.
    const isDir = e.isDir && !e.isBundle;
    items.set(e.rel, { size: isDir ? 0 : e.size, mtimeMs: e.mtimeMs, isDir });
  }
  // Folder totals, so a whole new folder can be shown and copied as one item.
  for (const [rel, item] of items) {
    if (item.isDir) continue;
    let parent = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
    while (parent) {
      const p = items.get(parent);
      if (p?.isDir) {
        p.files = (p.files ?? 0) + 1;
        p.size += item.size;
      }
      parent = parent.includes("/") ? parent.slice(0, parent.lastIndexOf("/")) : "";
    }
  }
  return { items, links };
}

const sameTime = (a: number, b: number) => Math.abs(a - b) <= MTIME_TOLERANCE_MS;

/**
 * Compares source with destination. A folder that exists on one side only is one entry (its contents
 * aren't listed separately). Files are equal when size and modification time match (2 s tolerance),
 * or, with method "checksum", when their contents match.
 */
export async function compareFolders(
  source: string,
  dest: string,
  options: CompareOptions = {},
): Promise<{
  entries: DiffEntry[];
  links: number;
}> {
  const [a, b] = await Promise.all([listTree(source, options), listTree(dest, options)]);
  const entries: DiffEntry[] = [];
  const toHash: DiffEntry[] = [];
  const coveredA: string[] = [];
  const coveredB: string[] = [];
  const under = (list: string[], rel: string) => list.some((d) => rel.startsWith(`${d}/`));
  const rels = [...new Set([...a.items.keys(), ...b.items.keys()])].sort();
  for (const rel of rels) {
    const s = a.items.get(rel);
    const d = b.items.get(rel);
    if (s && !d) {
      if (under(coveredA, rel)) continue;
      if (s.isDir) coveredA.push(rel);
      entries.push({ rel, status: "new", source: s });
    } else if (!s && d) {
      if (under(coveredB, rel)) continue;
      if (d.isDir) coveredB.push(rel);
      entries.push({ rel, status: "only-dest", dest: d });
    } else if (s && d) {
      if (s.isDir !== d.isDir) {
        entries.push({
          rel,
          status: "conflict",
          source: s,
          dest: d,
          reason: "A folder on one side, a file on the other",
        });
        if (s.isDir) coveredA.push(rel);
        if (d.isDir) coveredB.push(rel);
        continue;
      }
      if (s.isDir) continue;
      if (s.size === d.size && sameTime(s.mtimeMs, d.mtimeMs)) {
        entries.push({ rel, status: "identical", source: s, dest: d });
        continue;
      }
      const entry: DiffEntry = {
        rel,
        status: sameTime(s.mtimeMs, d.mtimeMs) || s.mtimeMs > d.mtimeMs ? "modified" : "dest-newer",
        source: s,
        dest: d,
      };
      entries.push(entry);
      if (options.method === "checksum" && s.size === d.size) toHash.push(entry);
    }
  }
  if (options.method === "checksum") {
    // Same size but different dates: compare the bytes.
    await mapLimit(
      toHash,
      4,
      async (e) => {
        const [x, y] = await Promise.all([
          hashFile(join(source, e.rel), "sha256", options.signal),
          hashFile(join(dest, e.rel), "sha256", options.signal),
        ]);
        if (x === y) e.status = "identical";
      },
      options.signal,
    );
    // Identical-looking files are checked too, to catch silent corruption.
    const quick = entries.filter((e) => e.status === "identical" && !toHash.includes(e));
    await mapLimit(
      quick,
      4,
      async (e) => {
        const [x, y] = await Promise.all([
          hashFile(join(source, e.rel), "sha256", options.signal),
          hashFile(join(dest, e.rel), "sha256", options.signal),
        ]);
        if (x !== y) {
          e.status = "modified";
          e.reason = "Same size and date, different contents";
        }
      },
      options.signal,
    );
  }
  return { entries, links: a.links + b.links };
}

export function countStatuses(entries: DiffEntry[]): Record<DiffStatus, number> {
  const out: Record<DiffStatus, number> = {
    identical: 0,
    new: 0,
    modified: 0,
    "dest-newer": 0,
    "only-dest": 0,
    conflict: 0,
  };
  for (const e of entries) out[e.status] += e.status === "new" && e.source?.isDir ? (e.source.files ?? 0) || 1 : 1;
  return out;
}
