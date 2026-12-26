import { formatBytes } from "../archive/entries";
import { extensionOf } from "../filesystem/names";
import { type FileKind, KIND_ORDER, kindOf } from "../kinds";
import type { ScanEntry } from "../scan/walk";
import { isRecord } from "../storage/versioned";

/** What a file must match. Every set field must match (AND); lists match any value (OR). */
export interface FileFilter {
  kinds?: FileKind[];
  extensions?: string[];
  nameContains?: string;
  /** Case-insensitive regular expression on the file name. */
  namePattern?: string;
  minBytes?: number;
  maxBytes?: number;
  /** Modified more than this many days ago. */
  olderThanDays?: number;
  /** Modified within this many days. */
  newerThanDays?: number;
  /** Look inside subfolders. Default false: only the folder's own items. */
  recursive?: boolean;
  /** Match folders too (default: files only). */
  includeFolders?: boolean;
  includeHidden?: boolean;
}

export type FilterCheck = { ok: true; filter: FileFilter } | { ok: false; reason: string };

const DAY = 86_400_000;

function cleanExtensions(list: unknown): string[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const exts = list
    .filter((e): e is string => typeof e === "string")
    .map((e) => e.trim().replace(/^\./, "").toLowerCase())
    .filter((e) => /^[a-z0-9_+-]{1,16}$/.test(e));
  return exts.length > 0 ? [...new Set(exts)] : undefined;
}

function num(value: unknown, min: number, max: number): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : undefined;
}

/** Validates untrusted filter data (from storage, imports or forms). */
export function validateFilter(value: unknown): FilterCheck {
  if (!isRecord(value)) return { ok: false, reason: "Not a filter" };
  const f: FileFilter = {};
  if (Array.isArray(value.kinds)) {
    const kinds = value.kinds.filter((k): k is FileKind => KIND_ORDER.includes(k as FileKind));
    if (kinds.length) f.kinds = [...new Set(kinds)];
  }
  const exts = cleanExtensions(value.extensions);
  if (exts) f.extensions = exts;
  if (typeof value.nameContains === "string" && value.nameContains.trim())
    f.nameContains = value.nameContains.trim().slice(0, 200);
  if (typeof value.namePattern === "string" && value.namePattern) {
    try {
      new RegExp(value.namePattern, "iu");
    } catch (error) {
      return { ok: false, reason: `Invalid name pattern: ${(error as Error).message}` };
    }
    f.namePattern = value.namePattern.slice(0, 500);
  }
  const minBytes = num(value.minBytes, 0, Number.MAX_SAFE_INTEGER);
  const maxBytes = num(value.maxBytes, 0, Number.MAX_SAFE_INTEGER);
  if (minBytes !== undefined) f.minBytes = minBytes;
  if (maxBytes !== undefined) f.maxBytes = maxBytes;
  if (minBytes !== undefined && maxBytes !== undefined && minBytes > maxBytes)
    return { ok: false, reason: "The minimum size is larger than the maximum" };
  const older = num(value.olderThanDays, 0, 36_500);
  const newer = num(value.newerThanDays, 0, 36_500);
  if (older !== undefined) f.olderThanDays = older;
  if (newer !== undefined) f.newerThanDays = newer;
  if (value.recursive === true) f.recursive = true;
  if (value.includeFolders === true) f.includeFolders = true;
  if (value.includeHidden === true) f.includeHidden = true;
  return { ok: true, filter: f };
}

export type EntryLike = Pick<ScanEntry, "name" | "isDir" | "size" | "mtimeMs">;

/** Turns a filter into a fast predicate. `now` is fixed for the whole run. */
export function compileFilter(filter: FileFilter, now: number = Date.now()): (entry: EntryLike) => boolean {
  const kinds = filter.kinds ? new Set(filter.kinds) : undefined;
  const exts = filter.extensions ? new Set(filter.extensions) : undefined;
  const contains = filter.nameContains?.toLowerCase();
  const pattern = filter.namePattern ? new RegExp(filter.namePattern, "iu") : undefined;
  const olderCut = filter.olderThanDays !== undefined ? now - filter.olderThanDays * DAY : undefined;
  const newerCut = filter.newerThanDays !== undefined ? now - filter.newerThanDays * DAY : undefined;
  return (e) => {
    if (e.isDir && !filter.includeFolders) return false;
    if (kinds && (e.isDir || !kinds.has(kindOf(e.name)))) return false;
    if (exts && (e.isDir || !exts.has(extensionOf(e.name)))) return false;
    if (contains && !e.name.toLowerCase().includes(contains)) return false;
    if (pattern && !pattern.test(e.name)) return false;
    if (filter.minBytes !== undefined && e.size < filter.minBytes) return false;
    if (filter.maxBytes !== undefined && e.size > filter.maxBytes) return false;
    if (olderCut !== undefined && e.mtimeMs > olderCut) return false;
    if (newerCut !== undefined && e.mtimeMs < newerCut) return false;
    return true;
  };
}

/** A short human description, e.g. "Images · larger than 1 MB · older than 30 days". */
export function describeFilter(filter: FileFilter): string {
  const parts: string[] = [];
  if (filter.kinds?.length) parts.push(filter.kinds.join(", "));
  if (filter.extensions?.length) parts.push(filter.extensions.map((e) => `.${e}`).join(", "));
  if (filter.nameContains) parts.push(`name contains “${filter.nameContains}”`);
  if (filter.namePattern) parts.push(`name matches /${filter.namePattern}/`);
  if (filter.minBytes !== undefined) parts.push(`larger than ${formatBytes(filter.minBytes)}`);
  if (filter.maxBytes !== undefined) parts.push(`smaller than ${formatBytes(filter.maxBytes)}`);
  if (filter.olderThanDays !== undefined) parts.push(`older than ${filter.olderThanDays} days`);
  if (filter.newerThanDays !== undefined) parts.push(`from the last ${filter.newerThanDays} days`);
  if (filter.recursive) parts.push("including subfolders");
  return parts.length ? parts.join(" · ") : "All files";
}

/** Parses "1.5 GB", "500k", "20 MB" into bytes (decimal units, like Finder). */
export function parseSize(text: string): number | undefined {
  const m = /^\s*(\d+(?:\.\d+)?)\s*([kmgt]?)b?\s*$/i.exec(text);
  if (!m) return undefined;
  const scale = { "": 1, k: 1e3, m: 1e6, g: 1e9, t: 1e12 }[m[2].toLowerCase() as "" | "k" | "m" | "g" | "t"];
  return Math.round(Number(m[1]) * scale);
}
