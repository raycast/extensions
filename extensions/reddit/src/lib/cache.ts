import { Cache } from "@raycast/api";

/**
 * Plaintext Raycast Cache strictly for non-secret, public read-only snapshots
 * (e.g., public subreddit metadata or popular subreddit directory).
 * NEVER store cookies, tokens, auth headers, modhashes, or private inbox/saved data here.
 */
const CACHE_VERSION = 2;
const DEFAULT_TTL_MS = 5 * 60_000;

interface StoredCachePayload<T> {
  version: number;
  cachedAt: number;
  data: T;
}

let cacheInstance: Cache | null = null;
const clearListeners = new Set<() => void>();

function getCache(): Cache {
  if (!cacheInstance) {
    cacheInstance = new Cache({ namespace: "reddit-public-v1" });
  }
  return cacheInstance;
}

export function subscribeCacheClear(listener: () => void): () => void {
  clearListeners.add(listener);
  return () => {
    clearListeners.delete(listener);
  };
}

export function readPublicCache<T>(key: string, maxAgeMs = DEFAULT_TTL_MS): T | null {
  const cache = getCache();
  try {
    const raw = cache.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCachePayload<T>> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.version !== CACHE_VERSION ||
      typeof parsed.cachedAt !== "number" ||
      !Number.isFinite(parsed.cachedAt) ||
      Date.now() - parsed.cachedAt > maxAgeMs ||
      !("data" in parsed) ||
      parsed.data === null ||
      parsed.data === undefined
    ) {
      try {
        cache.remove(key);
      } catch {
        // Ignore eviction errors.
      }
      return null;
    }
    return parsed.data;
  } catch {
    try {
      cache.remove(key);
    } catch {
      // Ignore eviction errors.
    }
    return null;
  }
}

export function writePublicCache<T>(key: string, data: T): void {
  const payload: StoredCachePayload<T> = {
    version: CACHE_VERSION,
    cachedAt: Date.now(),
    data,
  };
  try {
    getCache().set(key, JSON.stringify(payload));
  } catch {
    // Ignore disk cache write errors so live UI updates still succeed.
  }
}

export function removePublicCache(key: string): void {
  try {
    getCache().remove(key);
  } catch {
    // Ignore eviction errors.
  }
}

export function clearPublicCache(): void {
  try {
    getCache().clear();
  } catch {
    // Ignore cache clear failures.
  }
  for (const listener of clearListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors.
    }
  }
}
