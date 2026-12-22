import { Cache } from "@raycast/api";
import type { ForumCategoryNode, ForumTreeItem } from "./types";

const cache = new Cache();
const CACHE_VERSION = 1;
const PUBLIC_FORUM_INDEX_KEY = `fourpda.public.v${CACHE_VERSION}.forumIndex`;
const PUBLIC_FORUM_TREE_KEY = `fourpda.public.v${CACHE_VERSION}.forumTree`;

interface CachedEnvelope<T> {
  version: number;
  updatedAt: number;
  data: T;
}

const FORUM_DIRECTORY_TTL_MS = 12 * 60 * 60 * 1000;

function readPublicCache<T>(key: string, maxAgeMs: number): { data: T; updatedAt: number } | null {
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
    if (Date.now() - parsed.updatedAt > maxAgeMs) {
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
 * Reads cached public 4PDA forum index categories (contains no cookies, tokens, or private user data).
 */
export function getCachedForumIndex(): { data: ForumCategoryNode[]; updatedAt: number } | null {
  return readPublicCache<ForumCategoryNode[]>(PUBLIC_FORUM_INDEX_KEY, FORUM_DIRECTORY_TTL_MS);
}

/**
 * Persists public 4PDA forum index categories for fast Browse Forums startup.
 */
export function setCachedForumIndex(categories: ForumCategoryNode[]): void {
  if (categories.length === 0) return;
  writePublicCache(PUBLIC_FORUM_INDEX_KEY, categories);
}

/**
 * Reads cached public 4PDA forum tree items (contains no cookies, tokens, or private user data).
 */
export function getCachedForumTree(): { data: ForumTreeItem[]; updatedAt: number } | null {
  return readPublicCache<ForumTreeItem[]>(PUBLIC_FORUM_TREE_KEY, FORUM_DIRECTORY_TTL_MS);
}

/**
 * Persists public 4PDA forum tree items.
 */
export function setCachedForumTree(items: ForumTreeItem[]): void {
  if (items.length === 0) return;
  writePublicCache(PUBLIC_FORUM_TREE_KEY, items);
}

/** Clears cached public forum directory entries from Raycast Cache. */
export function clearPublicCache(): void {
  try {
    cache.remove(PUBLIC_FORUM_INDEX_KEY);
    cache.remove(PUBLIC_FORUM_TREE_KEY);
  } catch {
    // Ignore errors when clearing cache.
  }
}
