import { Cache, LocalStorage } from "@raycast/api";
import type { AppUpdate, StoredUpdates } from "./types";

const STORAGE_KEY = "shared-updates";
const CHECKED_AT_KEY = "shared-updates-checked-at";

/**
 * Cache is synchronous and shared across commands of the same extension.
 * Use this over LocalStorage when you need instant reads (e.g., menu bar init)
 * to avoid a blank-then-populated flicker.
 */
const cache = new Cache();

export function getStoredUpdatesSync(): AppUpdate[] {
  const raw = cache.get(STORAGE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as AppUpdate[];
  } catch {
    return [];
  }
}

/** The shared list with the time of its scan; `checkedAt` is undefined before the first one. */
export function getStoredSync(): StoredUpdates {
  const checkedAt = Number(cache.get(CHECKED_AT_KEY));
  return { updates: getStoredUpdatesSync(), checkedAt: checkedAt > 0 ? checkedAt : undefined };
}

/**
 * Async variant — kept for callers that already await LocalStorage.
 * Reads from Cache first for consistency.
 */
export async function getStoredUpdates(): Promise<AppUpdate[]> {
  const fromCache = getStoredUpdatesSync();
  if (fromCache.length > 0) return fromCache;
  // Fallback to legacy LocalStorage for backward compatibility with older installs
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as AppUpdate[];
  } catch {
    return [];
  }
}

export async function storeUpdates(updates: AppUpdate[]): Promise<void> {
  const serialized = JSON.stringify(updates);
  cache.set(STORAGE_KEY, serialized);
  await LocalStorage.setItem(STORAGE_KEY, serialized);
}

/**
 * Saves a full scan's list and stamps it with the time. `storeUpdates` alone, for an edit of the
 * list (an app upgraded in place), leaves the stamp saying when the sources were last asked.
 */
export async function storeScannedUpdates(updates: AppUpdate[]): Promise<StoredUpdates> {
  const checkedAt = Date.now();
  await storeUpdates(updates);
  cache.set(CHECKED_AT_KEY, String(checkedAt));
  return { updates, checkedAt };
}
