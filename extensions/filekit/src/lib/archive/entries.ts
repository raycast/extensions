export interface ArchiveEntry {
  name: string;
  size: number;
  isDirectory: boolean;
  isSymlink: boolean;
  /** Hard links (tar): the path they point to. */
  hardlinkTarget?: string;
  /** Device files, FIFOs and other special entries. */
  isSpecial?: boolean;
}

export interface ArchiveLimits {
  maxTotalBytes: number;
  maxEntries: number;
}

export const DEFAULT_LIMITS: ArchiveLimits = { maxTotalBytes: 10 * 1024 ** 3, maxEntries: 200_000 };

export type ArchiveCheck =
  { ok: true; totalBytes: number; entries: number; symlinks: number } | { ok: false; reason: string };

/** Splits an entry path into segments, treating backslashes as separators too. */
export function entrySegments(name: string): string[] {
  return name
    .replace(/\\/g, "/")
    .split("/")
    .filter((s) => s !== "" && s !== ".");
}

export function isUnsafePath(name: string): boolean {
  const normalized = name.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized) || normalized.startsWith("~")) {
    return true;
  }
  return entrySegments(name).some((s) => s === "..");
}

/**
 * Checks archive entries before anything is extracted: no absolute or parent-escaping paths, no
 * special files, no writing through a symlink entry, hard links stay inside, and the declared
 * total size and entry count stay under the limits.
 */
export function checkEntries(entries: ArchiveEntry[], limits: ArchiveLimits = DEFAULT_LIMITS): ArchiveCheck {
  if (entries.length > limits.maxEntries) {
    return {
      ok: false,
      reason: `It has ${entries.length.toLocaleString()} entries, more than the ${limits.maxEntries.toLocaleString()} allowed`,
    };
  }
  let total = 0;
  const links = new Set<string>();
  for (const entry of entries) {
    if (isUnsafePath(entry.name)) {
      return { ok: false, reason: `It contains an unsafe path: ${entry.name}` };
    }
    if (entry.isSpecial) {
      return { ok: false, reason: `It contains a special file: ${entry.name}` };
    }
    if (entry.hardlinkTarget !== undefined && isUnsafePath(entry.hardlinkTarget)) {
      return { ok: false, reason: `It contains a hard link that points outside: ${entry.name}` };
    }
    if (entry.isSymlink) {
      links.add(entrySegments(entry.name).join("/"));
    }
    total += Math.max(0, entry.size);
  }
  if (links.size > 0) {
    for (const entry of entries) {
      const segments = entrySegments(entry.name);
      for (let i = 1; i < segments.length; i += 1) {
        if (links.has(segments.slice(0, i).join("/"))) {
          return { ok: false, reason: `It writes through a symbolic link: ${entry.name}` };
        }
      }
    }
  }
  if (total > limits.maxTotalBytes) {
    return {
      ok: false,
      reason: `It expands to ${formatBytes(total)}, more than the ${formatBytes(limits.maxTotalBytes)} limit`,
    };
  }
  return { ok: true, totalBytes: total, entries: entries.length, symlinks: links.size };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1000) {
    return `${bytes} B`;
  }
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = -1;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}
