import { createHash } from "node:crypto";
import type { Config } from "./litellm";

export const BUDGET_MAX_AGE = 24 * 60 * 60 * 1000;

interface CacheStorage {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  clear(): void;
}

export interface CachedValue<T> {
  data: T;
  fetchedAt: number;
}

/** Both commands share a cache, but never reuse data after credentials change. */
export function createUsageCache(storage: CacheStorage) {
  const pending = new Map<string, Promise<unknown>>();

  function activate(config: Config): string {
    const identity = createHash("sha256")
      .update(JSON.stringify([config.baseUrl.trim().replace(/\/+$/, ""), config.apiKey.trim()]))
      .digest("hex");
    if (storage.get("identity") !== identity) {
      storage.clear();
      storage.set("identity", identity);
    }
    return identity;
  }

  function read<T>(identity: string, key: string): CachedValue<T> | undefined {
    if (storage.get("identity") !== identity) return undefined;
    try {
      const value = JSON.parse(storage.get(key) ?? "null") as CachedValue<T> | null;
      if (value && Number.isFinite(value.fetchedAt) && value.data !== undefined) return value;
    } catch {
      // An incomplete cache write should behave like a cache miss.
    }
    return undefined;
  }

  async function load<T>(
    identity: string,
    key: string,
    maxAge: number,
    fetcher: () => Promise<T>,
    force = false,
  ): Promise<void> {
    const cached = read<T>(identity, key);
    if (!force && cached && Date.now() - cached.fetchedAt < maxAge) return;

    const requestKey = `${identity}:${key}`;
    const existing = pending.get(requestKey);
    if (existing) {
      await existing;
      return;
    }

    const request = (async () => {
      const data = await fetcher();
      // A request started for the previous key must not repopulate the new cache.
      if (storage.get("identity") === identity) {
        storage.set(key, JSON.stringify({ data, fetchedAt: Date.now() }));
      }
    })();
    pending.set(requestKey, request);
    try {
      await request;
    } finally {
      pending.delete(requestKey);
    }
  }

  return { activate, read, load };
}

export function usageRefreshInterval(value: string | undefined): number {
  return (value === "1m" ? 1 : value === "5m" ? 5 : 15) * 60 * 1000;
}
