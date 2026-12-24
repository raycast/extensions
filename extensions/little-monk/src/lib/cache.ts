import { Cache } from "@raycast/api";
import type { RaycastSnapshot } from "./types";

const SNAPSHOT_CACHE_KEY = "raycast-snapshot.v1";
const SNAPSHOT_DEDUPE_MS = 20_000;

const cache = new Cache();

interface CachedSnapshot {
  fetchedAt: number;
  timeZone: string;
  snapshot: RaycastSnapshot;
}

export function readCachedSnapshot(): RaycastSnapshot | null {
  const raw = cache.get(SNAPSHOT_CACHE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CachedSnapshot;
    return parsed.snapshot ?? null;
  } catch {
    return null;
  }
}

export function readFreshCachedSnapshot(timeZone: string): RaycastSnapshot | null {
  const raw = cache.get(SNAPSHOT_CACHE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CachedSnapshot;
    if (parsed.timeZone === timeZone && Date.now() - parsed.fetchedAt < SNAPSHOT_DEDUPE_MS) {
      return parsed.snapshot;
    }
  } catch {
    return null;
  }
  return null;
}

export function writeCachedSnapshot(snapshot: RaycastSnapshot, timeZone: string): void {
  const payload: CachedSnapshot = { fetchedAt: Date.now(), timeZone, snapshot };
  cache.set(SNAPSHOT_CACHE_KEY, JSON.stringify(payload));
}

export function clearSnapshotCache(): void {
  cache.remove(SNAPSHOT_CACHE_KEY);
}
