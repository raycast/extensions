import { Cache } from "@raycast/api";
import { StorageSnapshot } from "./types";

const cache = new Cache({ namespace: "device-storage" });

function getCacheKey(): string {
  return `snapshot:${process.platform}`;
}

export function readCachedSnapshot(): StorageSnapshot | null {
  try {
    const raw = cache.get(getCacheKey());
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StorageSnapshot>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !parsed.volume ||
      typeof parsed.volume.totalBytes !== "number" ||
      !Array.isArray(parsed.categories) ||
      typeof parsed.scannedAt !== "number"
    ) {
      return null;
    }
    return parsed as StorageSnapshot;
  } catch {
    return null;
  }
}

export function writeCachedSnapshot(snapshot: StorageSnapshot): void {
  try {
    cache.set(getCacheKey(), JSON.stringify(snapshot));
  } catch {
    // Ignore cache write errors
  }
}

export function isCacheStale(snapshot: StorageSnapshot | null, maxAgeMinutes: number): boolean {
  if (!snapshot || !snapshot.categoriesComplete) {
    return true;
  }
  const ageMs = Date.now() - snapshot.scannedAt;
  return ageMs > maxAgeMinutes * 60 * 1000;
}
