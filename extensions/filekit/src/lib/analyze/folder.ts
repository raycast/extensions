import { extensionOf } from "../filesystem/names";
import { type FileKind, kindOf } from "../kinds";
import { LinkTracker, type ScanEntry, walk, type WalkOptions, type WalkStats } from "../scan/walk";
import { bundleSize } from "../scan/walk";

export interface Bucket {
  key: string;
  bytes: number;
  files: number;
}

export interface FolderAnalysis {
  root: string;
  bytes: number;
  files: number;
  folders: number;
  /** Direct children of the root (folders summed recursively), largest first. */
  children: (Bucket & { path: string; isDir: boolean })[];
  kinds: Bucket[];
  extensions: Bucket[];
  largest: ScanEntry[];
  oldest: ScanEntry[];
  stats: WalkStats;
}

const TOP = 50;

function insertTop(list: ScanEntry[], e: ScanEntry, better: (a: ScanEntry, b: ScanEntry) => boolean) {
  if (list.length < TOP) {
    list.push(e);
  } else if (better(e, list[list.length - 1])) {
    list[list.length - 1] = e;
  } else {
    return;
  }
  list.sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0));
}

/**
 * One streaming pass over a folder: total size and counts, per-child totals, kinds, extensions,
 * the largest and the oldest files. Hard links count once; packages (.app) count as one file.
 */
export async function analyzeFolder(root: string, options: WalkOptions = {}): Promise<FolderAnalysis> {
  const stats: WalkStats = { count: 0, truncated: false, unreadable: [] };
  const links = new LinkTracker();
  const children = new Map<string, Bucket & { path: string; isDir: boolean }>();
  const kinds = new Map<FileKind, Bucket>();
  const exts = new Map<string, Bucket>();
  const largest: ScanEntry[] = [];
  const oldest: ScanEntry[] = [];
  let bytes = 0;
  let files = 0;
  let folders = 0;

  for await (const e of walk(root, { includeHidden: true, ...options }, stats)) {
    const top = e.rel.split("/")[0];
    if (e.depth === 0) children.set(top, { key: top, path: e.path, isDir: e.isDir && !e.isBundle, bytes: 0, files: 0 });
    if (e.isDir && !e.isBundle) {
      folders += 1;
      continue;
    }
    if (e.isLink || !links.first(e)) continue;
    const size = e.isBundle ? await bundleSize(e.path, options.signal) : e.size;
    const entry = e.isBundle ? { ...e, size } : e;
    bytes += size;
    files += 1;
    const child = children.get(top);
    if (child) {
      child.bytes += size;
      child.files += 1;
    }
    const kind = e.isBundle ? "Installers" : kindOf(e.name);
    const k = kinds.get(kind) ?? { key: kind, bytes: 0, files: 0 };
    k.bytes += size;
    k.files += 1;
    kinds.set(kind, k);
    const ext = e.isBundle ? extensionOf(e.name) || "bundle" : extensionOf(e.name) || "none";
    const x = exts.get(ext) ?? { key: ext, bytes: 0, files: 0 };
    x.bytes += size;
    x.files += 1;
    exts.set(ext, x);
    insertTop(largest, entry, (a, b) => a.size > b.size);
    insertTop(oldest, entry, (a, b) => a.mtimeMs < b.mtimeMs);
  }

  const bySize = (a: Bucket, b: Bucket) => b.bytes - a.bytes;
  return {
    root,
    bytes,
    files,
    folders,
    children: [...children.values()].sort(bySize),
    kinds: [...kinds.values()].sort(bySize),
    extensions: [...exts.values()].sort(bySize),
    largest,
    oldest,
    stats,
  };
}

/** A text bar for list subtitles and Markdown, e.g. "██████░░░░". */
export function bar(fraction: number, width = 12): string {
  const filled = Math.max(0, Math.min(width, Math.round(fraction * width)));
  return "█".repeat(filled) + "░".repeat(width - filled);
}
