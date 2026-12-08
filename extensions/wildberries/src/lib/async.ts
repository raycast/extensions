import { Cache } from "@raycast/api";
import type { RecentProductEntry } from "../types/wildberries";

export const CACHE_VERSION = 1;

const PUBLIC_CACHE_NAMESPACE = "wildberries-public-v1";
const PUBLIC_CACHE_INDEX_KEY = `v${CACHE_VERSION}:index`;
const RECENT_PRODUCTS_KEY = `v${CACHE_VERSION}:recent-products`;
const MAX_PUBLIC_CACHE_KEYS = 80;
const MAX_RECENT_PRODUCTS = 15;

let publicCacheSingleton: Cache | null = null;

function getCacheInstance(): Cache {
  if (!publicCacheSingleton) {
    publicCacheSingleton = new Cache({ namespace: PUBLIC_CACHE_NAMESPACE });
  }
  return publicCacheSingleton;
}

/** Creates an AbortError compatible with `@raycast/utils` `usePromise` cancellation detection. */
export function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error && signal.reason.name === "AbortError") {
    return signal.reason;
  }
  const err = new Error("The operation was aborted.");
  err.name = "AbortError";
  return err;
}

/** Returns true when an error represents an aborted operation. */
export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { name?: string }).name === "AbortError";
}

/**
 * Wraps a shared/deduplicated promise with caller-scoped `AbortSignal` racing.
 * Prevents React StrictMode mount-1 aborts from poisoning mount-2 shared promises.
 */
export function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError(signal));

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError(signal));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/** Sleeps for `ms` milliseconds while respecting optional `AbortSignal`. */
export function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(createAbortError(signal));
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

interface StoredPublicCacheEnvelope<T> {
  v: number;
  expiresAt: number;
  data: T;
}

function readPublicIndex(cache: Cache): string[] {
  try {
    const raw = cache.get(PUBLIC_CACHE_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function writePublicIndex(cache: Cache, keys: string[]): void {
  try {
    cache.set(PUBLIC_CACHE_INDEX_KEY, JSON.stringify(keys));
  } catch {
    // Best-effort index tracking
  }
}

/**
 * Reads a sanitized public catalog/product entry from Raycast's plaintext `Cache`.
 * NEVER used for cookies, tokens, proxy URLs, or authenticated personal data.
 */
export function getPublicCache<T>(key: string): T | undefined {
  const cache = getCacheInstance();
  const fullKey = `v${CACHE_VERSION}:pub:${key}`;
  try {
    const raw = cache.get(fullKey);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as StoredPublicCacheEnvelope<T>;
    if (
      !parsed ||
      parsed.v !== CACHE_VERSION ||
      typeof parsed.expiresAt !== "number" ||
      Date.now() >= parsed.expiresAt
    ) {
      cache.remove(fullKey);
      return undefined;
    }
    return parsed.data;
  } catch {
    try {
      cache.remove(fullKey);
    } catch {
      // ignore eviction failure
    }
    return undefined;
  }
}

/**
 * Stores a sanitized public catalog/product entry in Raycast's `Cache`.
 * Callers must pass only public, non-secret catalog data (zero cookies, headers, credentials, or account PII).
 */
export function setPublicCache<T>(key: string, data: T, ttlMs: number): void {
  if (ttlMs <= 0) return;
  const cache = getCacheInstance();
  const fullKey = `v${CACHE_VERSION}:pub:${key}`;
  try {
    const envelope: StoredPublicCacheEnvelope<T> = {
      v: CACHE_VERSION,
      expiresAt: Date.now() + ttlMs,
      data,
    };
    cache.set(fullKey, JSON.stringify(envelope));
    const idx = readPublicIndex(cache).filter((k) => k !== fullKey);
    idx.push(fullKey);
    while (idx.length > MAX_PUBLIC_CACHE_KEYS) {
      const oldest = idx.shift();
      if (oldest) cache.remove(oldest);
    }
    writePublicIndex(cache, idx);
  } catch {
    // Never let disk cache errors break live UI
  }
}

export function getPublicCacheCount(): number {
  const cache = getCacheInstance();
  const keys = readPublicIndex(cache);
  let alive = 0;
  const liveKeys: string[] = [];
  const now = Date.now();
  for (const fullKey of keys) {
    try {
      const raw = cache.get(fullKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { v?: number; expiresAt?: number };
      if (parsed?.v === CACHE_VERSION && typeof parsed.expiresAt === "number" && parsed.expiresAt > now) {
        alive += 1;
        liveKeys.push(fullKey);
      } else {
        cache.remove(fullKey);
      }
    } catch {
      cache.remove(fullKey);
    }
  }
  if (liveKeys.length !== keys.length) {
    writePublicIndex(cache, liveKeys);
  }
  return alive;
}

export function clearPublicCache(): void {
  try {
    getCacheInstance().clear();
  } catch {
    // ignore
  }
}

/** Loads recently inspected public product summaries (zero secrets, public catalog metadata only). */
export function getRecentProducts(): RecentProductEntry[] {
  const cache = getCacheInstance();
  try {
    const raw = cache.get(RECENT_PRODUCTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is RecentProductEntry =>
      Boolean(item && typeof item === "object" && typeof (item as RecentProductEntry).nmId === "number"),
    );
  } catch {
    return [];
  }
}

/** Saves a recently inspected public product summary into the public cache list. */
export function recordRecentProduct(entry: RecentProductEntry): void {
  const cache = getCacheInstance();
  try {
    const sanitized: RecentProductEntry = {
      nmId: entry.nmId,
      title: entry.title,
      ...(entry.brand ? { brand: entry.brand } : {}),
      url: entry.url,
      ...(entry.walletPrice !== undefined ? { walletPrice: entry.walletPrice } : {}),
      ...(entry.regularPrice !== undefined ? { regularPrice: entry.regularPrice } : {}),
      ...(entry.rating !== undefined ? { rating: entry.rating } : {}),
      ...(entry.imageUrl ? { imageUrl: entry.imageUrl } : {}),
      inspectedAt: entry.inspectedAt,
    };
    const existing = getRecentProducts().filter((item) => item.nmId !== sanitized.nmId);
    const updated = [sanitized, ...existing].slice(0, MAX_RECENT_PRODUCTS);
    cache.set(RECENT_PRODUCTS_KEY, JSON.stringify(updated));
  } catch {
    // Best-effort history recording
  }
}
