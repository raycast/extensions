import { Cache } from "@raycast/api";
import { DEFAULT_TTL_MS, MetadataCache } from "./cache";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class RaycastMetadataCache implements MetadataCache {
  private readonly cache: Cache;

  constructor(namespace: string) {
    this.cache = new Cache({ namespace });
  }

  get<T>(key: string): T | undefined {
    const raw = this.cache.get(key);
    if (!raw) {
      return undefined;
    }
    try {
      const entry = JSON.parse(raw) as CacheEntry<T>;
      if (typeof entry.expiresAt === "number" && Date.now() > entry.expiresAt) {
        this.cache.remove(key);
        return undefined;
      }
      return entry.value;
    } catch {
      return undefined;
    }
  }

  set<T>(key: string, value: T, ttlMs: number = DEFAULT_TTL_MS): void {
    const entry: CacheEntry<T> = { value, expiresAt: Date.now() + ttlMs };
    this.cache.set(key, JSON.stringify(entry));
  }

  remove(key: string): void {
    this.cache.remove(key);
  }

  clear(): void {
    this.cache.clear();
  }
}

export function cacheForProfile(profileId: string): RaycastMetadataCache {
  return new RaycastMetadataCache(`odoo-${profileId}`);
}

export function clearProfileCache(profileId: string): void {
  new Cache({ namespace: `odoo-${profileId}` }).clear();
}
