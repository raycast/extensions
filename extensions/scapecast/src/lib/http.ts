import { Cache } from "@raycast/api";

// The OSRS Wiki asks for a User-Agent that says what the requests are for:
// https://oldschool.runescape.wiki/w/RuneScape:Real-time_Prices#Please_set_a_descriptive_User-Agent!
export const USER_AGENT = "Scapecast Raycast extension - https://www.raycast.com/jakebrehm/scapecast";

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;

type CacheEntry<T> = { fetchedAt: number; data: T };

const defaultCache = new Cache({ capacity: 10 * 1024 * 1024 });

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`Request failed with status ${status}`);
  }
}

export async function apiFetch(url: string, method: "GET" | "POST" = "GET"): Promise<Response> {
  const response = await fetch(url, { method, headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) throw new HttpError(response.status);
  return response;
}

// Falls back to stale cached data when a request fails, unless `force` asks for fresh data.
export async function cachedJson<T>(
  key: string,
  url: string,
  options: { ttl: number; force?: boolean; cache?: Cache; transform?: (raw: unknown) => T },
): Promise<T> {
  const cache = options.cache ?? defaultCache;
  const cached = readCache<T>(key, cache);
  if (cached && !options.force && Date.now() - cached.fetchedAt < options.ttl) return cached.data;

  const startedAt = Date.now();
  try {
    const raw: unknown = await (await apiFetch(url)).json();
    const data = options.transform ? options.transform(raw) : (raw as T);
    // A request that started later may have finished first: don't replace its newer copy.
    const latest = readCache<T>(key, cache);
    if (!latest || latest.fetchedAt < startedAt) writeCache(key, data, cache, startedAt);
    return data;
  } catch (error) {
    if (cached && !options.force) return cached.data;
    throw error;
  }
}

export function writeCache<T>(key: string, data: T, cache = defaultCache, fetchedAt = Date.now()): void {
  cache.set(key, JSON.stringify({ fetchedAt, data } satisfies CacheEntry<T>));
}

// The cached copy, however old, without making a request.
export function readCachedJson<T>(key: string, cache = defaultCache): T | undefined {
  return readCache<T>(key, cache)?.data;
}

function readCache<T>(key: string, cache: Cache): CacheEntry<T> | undefined {
  const value = cache.get(key);
  return value ? (JSON.parse(value) as CacheEntry<T>) : undefined;
}
