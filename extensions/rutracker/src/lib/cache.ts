import { Cache } from "@raycast/api";
import type { ForumTreeParsed, RecentTopicEntry } from "./types";

const CACHE_VERSION = 1;
const FORUM_TREE_TTL_MS = 30 * 60 * 1000;
const RECENT_TOPICS_KEY = "recent_topics";
const MAX_RECENT_TOPICS = 20;

interface StoredCachePayload<T> {
  version: number;
  cachedAt: number;
  data: T;
}

let cacheInstance: Cache | null = null;
const clearListeners = new Set<() => void>();

/**
 * Raycast plaintext Cache is strictly reserved for NON-SENSITIVE public catalog data
 * (forum category tree and public topic IDs/titles). Session cookies, tokens, private messages,
 * and personal account data are NEVER written here.
 */
function getPublicCache(): Cache {
  if (!cacheInstance) {
    cacheInstance = new Cache({ namespace: "rutracker-public-v1" });
  }
  return cacheInstance;
}

export function subscribePublicCacheClear(listener: () => void): () => void {
  clearListeners.add(listener);
  return () => {
    clearListeners.delete(listener);
  };
}

export function clearPublicCache(): void {
  try {
    getPublicCache().clear();
  } catch {
    // Ignore disk cache clear errors.
  }
  for (const listener of clearListeners) {
    listener();
  }
}

function buildForumTreeKey(siteOrigin: string): string {
  return `forum_tree:${siteOrigin}`;
}

export function readCachedForumTree(
  siteOrigin: string,
): { data: ForumTreeParsed; cachedAt: number; fresh: boolean } | null {
  const cache = getPublicCache();
  const key = buildForumTreeKey(siteOrigin);
  try {
    const raw = cache.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCachePayload<ForumTreeParsed>> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.version !== CACHE_VERSION ||
      typeof parsed.cachedAt !== "number" ||
      !Number.isFinite(parsed.cachedAt) ||
      !parsed.data ||
      !Array.isArray(parsed.data.categories) ||
      !Array.isArray(parsed.data.forums)
    ) {
      cache.remove(key);
      return null;
    }
    return {
      data: parsed.data,
      cachedAt: parsed.cachedAt,
      fresh: Date.now() - parsed.cachedAt < FORUM_TREE_TTL_MS,
    };
  } catch {
    try {
      cache.remove(key);
    } catch {
      // Ignore cache eviction error.
    }
    return null;
  }
}

export function writeCachedForumTree(siteOrigin: string, data: ForumTreeParsed): number {
  const cachedAt = Date.now();
  // Explicitly allowlist public catalog fields only.
  const sanitized: ForumTreeParsed = {
    ...(data.updated_at ? { updated_at: data.updated_at } : {}),
    categories: data.categories.map((c) => ({ id: c.id, title: c.title })),
    forums: data.forums.map((f) => ({
      id: f.id,
      name: f.name,
      category_id: f.category_id,
      ...(f.category_name ? { category_name: f.category_name } : {}),
      depth: f.depth,
      ...(f.parent_id !== undefined ? { parent_id: f.parent_id } : {}),
      url: f.url,
    })),
  };
  const payload: StoredCachePayload<ForumTreeParsed> = {
    version: CACHE_VERSION,
    cachedAt,
    data: sanitized,
  };
  try {
    getPublicCache().set(buildForumTreeKey(siteOrigin), JSON.stringify(payload));
  } catch {
    // Ignore persistence error so live UI continues smoothly.
  }
  return cachedAt;
}

export function readRecentTopics(): RecentTopicEntry[] {
  const cache = getPublicCache();
  try {
    const raw = cache.get(RECENT_TOPICS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredCachePayload<RecentTopicEntry[]>> | null;
    if (!parsed || parsed.version !== CACHE_VERSION || !Array.isArray(parsed.data)) {
      cache.remove(RECENT_TOPICS_KEY);
      return [];
    }
    return parsed.data.filter(
      (item): item is RecentTopicEntry =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof item.topic_id === "number" &&
        item.topic_id > 0 &&
        typeof item.title === "string",
    );
  } catch {
    try {
      cache.remove(RECENT_TOPICS_KEY);
    } catch {
      // Ignore eviction error.
    }
    return [];
  }
}

export function recordRecentTopic(entry: Omit<RecentTopicEntry, "inspected_at">): void {
  const current = readRecentTopics().filter((item) => item.topic_id !== entry.topic_id);
  const next: RecentTopicEntry[] = [
    {
      topic_id: entry.topic_id,
      title: entry.title,
      ...(entry.forum_name ? { forum_name: entry.forum_name } : {}),
      ...(entry.size_human ? { size_human: entry.size_human } : {}),
      inspected_at: Date.now(),
    },
    ...current,
  ].slice(0, MAX_RECENT_TOPICS);

  const payload: StoredCachePayload<RecentTopicEntry[]> = {
    version: CACHE_VERSION,
    cachedAt: Date.now(),
    data: next,
  };
  try {
    getPublicCache().set(RECENT_TOPICS_KEY, JSON.stringify(payload));
  } catch {
    // Ignore persistence error.
  }
}

export function clearRecentTopics(): void {
  try {
    getPublicCache().remove(RECENT_TOPICS_KEY);
  } catch {
    // Ignore removal error.
  }
}
