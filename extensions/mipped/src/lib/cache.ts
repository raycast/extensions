import { Cache } from "@raycast/api";
import type { ForumCategory, RecentThreadEntry } from "./types";

const cache = new Cache();
const CACHE_VERSION = 1;
const PUBLIC_CATEGORIES_KEY = `mipped.public.v${CACHE_VERSION}.categories`;
const PUBLIC_RECENT_THREADS_KEY = `mipped.public.v${CACHE_VERSION}.recentThreads`;

const CATEGORIES_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_RECENT_THREADS = 25;

interface CachedEnvelope<T> {
  version: number;
  updatedAt: number;
  data: T;
}

function readPublicCache<T>(key: string, maxAgeMs?: number): { data: T; updatedAt: number } | null {
  try {
    const raw = cache.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedEnvelope<T>>;
    if (
      !parsed ||
      parsed.version !== CACHE_VERSION ||
      typeof parsed.updatedAt !== "number" ||
      parsed.data === undefined
    ) {
      cache.remove(key);
      return null;
    }
    if (maxAgeMs !== undefined && Date.now() - parsed.updatedAt > maxAgeMs) {
      return null;
    }
    return { data: parsed.data, updatedAt: parsed.updatedAt };
  } catch {
    try {
      cache.remove(key);
    } catch {
      // Ignore cleanup errors on corrupt cache entries.
    }
    return null;
  }
}

function writePublicCache<T>(key: string, data: T): void {
  try {
    const payload: CachedEnvelope<T> = {
      version: CACHE_VERSION,
      updatedAt: Date.now(),
      data,
    };
    cache.set(key, JSON.stringify(payload));
  } catch {
    // Disk cache failures must never interrupt live UI updates.
  }
}

/**
 * Strips personal per-account flags (`unread`) before persisting the public
 * Mipped forum directory in Raycast's plaintext Cache.
 */
function prepareCategoriesForCache(categories: ForumCategory[]): ForumCategory[] {
  return categories.map((cat) => {
    const { unread: _unread, ...publicFields } = cat;
    void _unread;
    return publicFields;
  });
}

/**
 * Reads cached public Mipped forum categories (contains no cookies, tokens, DMs, or alerts).
 */
export function getCachedCategories(): { data: ForumCategory[]; updatedAt: number } | null {
  return readPublicCache<ForumCategory[]>(PUBLIC_CATEGORIES_KEY, CATEGORIES_TTL_MS);
}

/**
 * Persists sanitized public Mipped forum categories for fast Browse Forums startup.
 */
export function setCachedCategories(categories: ForumCategory[]): void {
  if (categories.length === 0) return;
  writePublicCache(PUBLIC_CATEGORIES_KEY, prepareCategoriesForCache(categories));
}

/**
 * Reads recently inspected public Mipped threads (public thread ID/title/URL only).
 */
export function readRecentThreads(): RecentThreadEntry[] {
  const cached = readPublicCache<RecentThreadEntry[]>(PUBLIC_RECENT_THREADS_KEY);
  if (!cached || !Array.isArray(cached.data)) return [];
  return cached.data.filter(
    (item): item is RecentThreadEntry =>
      Boolean(item) &&
      typeof item.thread_id === "number" &&
      item.thread_id > 0 &&
      typeof item.title === "string" &&
      typeof item.url === "string" &&
      typeof item.inspected_at === "number",
  );
}

/**
 * Records a public Mipped thread in recent lookup history.
 * Never call for private Direct Messages, alerts, or auth data.
 */
export function recordRecentThread(entry: Omit<RecentThreadEntry, "inspected_at">): void {
  if (!entry.thread_id || !entry.title.trim() || !entry.url.trim()) return;
  const existing = readRecentThreads().filter((item) => item.thread_id !== entry.thread_id);
  const next: RecentThreadEntry[] = [
    {
      thread_id: entry.thread_id,
      title: entry.title.trim(),
      ...(entry.prefix?.trim() ? { prefix: entry.prefix.trim() } : {}),
      ...(entry.forum?.trim() ? { forum: entry.forum.trim() } : {}),
      url: entry.url.trim(),
      inspected_at: Date.now(),
    },
    ...existing,
  ].slice(0, MAX_RECENT_THREADS);
  writePublicCache(PUBLIC_RECENT_THREADS_KEY, next);
}

/** Clears recently inspected public threads from Raycast Cache. */
export function clearRecentThreads(): void {
  try {
    cache.remove(PUBLIC_RECENT_THREADS_KEY);
  } catch {
    // Ignore errors when clearing cache.
  }
}

/** Clears all public cached Mipped directory entries. */
export function clearPublicCache(): void {
  try {
    cache.remove(PUBLIC_CATEGORIES_KEY);
    cache.remove(PUBLIC_RECENT_THREADS_KEY);
  } catch {
    // Ignore errors when clearing cache.
  }
}
