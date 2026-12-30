export type HistoryClearScope = "both" | "filter" | "extract";
export type HistoryEntryCategory = "filter" | "extract";

export function isHistoryClearScope(value: unknown): value is HistoryClearScope {
  return value === "both" || value === "filter" || value === "extract";
}

export interface TimestampedHistoryEntry {
  value: string;
  createdAt?: number | string;
}

export type HistoryEntry = string | TimestampedHistoryEntry;

export const FILTER_HISTORY_KEYS = ["history.filterText-string"] as const;
export const EXTRACT_HISTORY_KEYS = ["history.extractInfo-filter", "history.extractInfo-replacement"] as const;

const FILTER_HISTORY_KEY_SET = new Set<string>(FILTER_HISTORY_KEYS);
const EXTRACT_HISTORY_KEY_SET = new Set<string>(EXTRACT_HISTORY_KEYS);

const MS_PER_DAY = 86_400_000;

export function getHistoryKeysForScope(scope: HistoryClearScope): string[] {
  if (scope === "filter") {
    return [...FILTER_HISTORY_KEYS];
  }
  if (scope === "extract") {
    return [...EXTRACT_HISTORY_KEYS];
  }
  return [...FILTER_HISTORY_KEYS, ...EXTRACT_HISTORY_KEYS];
}

export function getHistoryKeyCategory(key: string): HistoryEntryCategory | undefined {
  if (FILTER_HISTORY_KEY_SET.has(key)) {
    return "filter";
  }
  if (EXTRACT_HISTORY_KEY_SET.has(key)) {
    return "extract";
  }
  return undefined;
}

export function shouldClearHistoryKey(key: string, scope: HistoryClearScope): boolean {
  const category = getHistoryKeyCategory(key);
  if (!category) {
    return false;
  }
  return scope === "both" || scope === category;
}

export interface FilterHistoryOptions {
  scope: HistoryClearScope;
  entryCategory?: HistoryEntryCategory;
  olderThanDays?: number;
  now?: number;
}

export interface FilterHistoryResult<T extends HistoryEntry = HistoryEntry> {
  kept: T[];
  removed: T[];
}

export function parseHistoryEntryTimestamp(entry: HistoryEntry): number | undefined {
  if (typeof entry === "string" || entry.createdAt === undefined) {
    return undefined;
  }
  if (typeof entry.createdAt === "number") {
    return Number.isFinite(entry.createdAt) ? entry.createdAt : undefined;
  }
  const parsed = Date.parse(entry.createdAt);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Pure helper for scoped and age-based history filtering.
 * Supports legacy plain-string entries cleanly:
 * - When `olderThanDays` is omitted or `0`, all in-scope entries (including plain strings) are removed.
 * - When `olderThanDays > 0`, entries without a valid timestamp are kept because their age is unknown.
 */
export function filterHistoryEntries<T extends HistoryEntry>(
  entries: readonly T[],
  options: FilterHistoryOptions,
): FilterHistoryResult<T> {
  const { scope, entryCategory, olderThanDays, now = Date.now() } = options;

  if (olderThanDays !== undefined && (!Number.isFinite(olderThanDays) || olderThanDays < 0)) {
    throw new Error("olderThanDays must be a non-negative number.");
  }

  const inScope = entryCategory === undefined || scope === "both" || scope === entryCategory;
  if (!inScope) {
    return { kept: [...entries], removed: [] };
  }

  const hasAgeLimit = olderThanDays !== undefined && olderThanDays > 0;
  const cutoffMs = hasAgeLimit ? now - olderThanDays * MS_PER_DAY : undefined;

  const kept: T[] = [];
  const removed: T[] = [];

  for (const entry of entries) {
    if (cutoffMs === undefined) {
      removed.push(entry);
      continue;
    }
    const ts = parseHistoryEntryTimestamp(entry);
    if (ts !== undefined && ts < cutoffMs) {
      removed.push(entry);
    } else {
      kept.push(entry);
    }
  }

  return { kept, removed };
}

/**
 * Filters a record of history buckets keyed by storage key, leaving unrelated keys
 * (such as recent outputs) untouched.
 */
export function filterHistoryByKey<T extends HistoryEntry>(
  store: Readonly<Record<string, readonly T[]>>,
  options: Omit<FilterHistoryOptions, "entryCategory">,
): { store: Record<string, T[]>; removedCount: number } {
  const nextStore: Record<string, T[]> = {};
  let removedCount = 0;

  for (const [key, entries] of Object.entries(store)) {
    const category = getHistoryKeyCategory(key);
    if (!category) {
      nextStore[key] = [...entries];
      continue;
    }
    const { kept, removed } = filterHistoryEntries(entries, { ...options, entryCategory: category });
    nextStore[key] = kept;
    removedCount += removed.length;
  }

  return { store: nextStore, removedCount };
}
