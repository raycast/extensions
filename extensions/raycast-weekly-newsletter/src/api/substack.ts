import { Cache } from "@raycast/api";
import { CACHE_KEY, CACHE_TTL, POSTS_PAGE_SIZE, PUBLICATION_URL } from "../lib/constants";
import type { SubstackApiResponse, SubstackPost } from "../types/post";

const cache = new Cache();

const headers = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
  Accept: "application/json",
};

type FetchPostsOptions = {
  limit?: number;
  cursor?: string;
};

function ensureReadingTime(post: SubstackPost): SubstackPost {
  return {
    ...post,
    reading_time: Math.ceil((post.wordcount || 0) / 200),
  };
}

export async function fetchPosts({
  limit = POSTS_PAGE_SIZE,
  cursor,
}: FetchPostsOptions = {}): Promise<SubstackApiResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);

  const cacheKey = `${CACHE_KEY}-${params}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    const { page, timestamp } = JSON.parse(cached);
    if (Date.now() - timestamp < CACHE_TTL) {
      return page;
    }
  }

  const response = await fetch(`${PUBLICATION_URL}/api/v1/posts?${params}`, { headers });
  if (!response.ok) {
    throw new Error(`Failed to fetch posts: ${response.status} ${response.statusText}`);
  }

  const { posts, nextCursor } = (await response.json()) as SubstackApiResponse;
  const page = {
    posts: posts.map(ensureReadingTime).sort((a, b) => Date.parse(b.post_date) - Date.parse(a.post_date)),
    nextCursor,
  };
  cache.set(cacheKey, JSON.stringify({ page, timestamp: Date.now() }));
  return page;
}

export async function fetchPost(slug: string): Promise<SubstackPost> {
  const cacheKey = `post-${slug}`;
  const cached = cache.get(cacheKey);

  if (cached) {
    const { post, timestamp } = JSON.parse(cached);
    if (Date.now() - timestamp < CACHE_TTL) {
      return ensureReadingTime(post);
    }
  }

  const response = await fetch(`${PUBLICATION_URL}/api/v1/posts/${slug}`, {
    headers,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch post: ${response.statusText}`);
  }

  const post = (await response.json()) as SubstackPost;
  const transformedPost = ensureReadingTime(post);

  cache.set(cacheKey, JSON.stringify({ post: transformedPost, timestamp: Date.now() }));

  return transformedPost;
}

export function clearPostsCache() {
  cache.clear();
}

export function getPostUrl(slug: string): string {
  return `${PUBLICATION_URL}/p/${slug}`;
}

export function getSubscribeUrl(): string {
  return `${PUBLICATION_URL}?utm_source=raycast&utm_medium=raycast-extension`;
}
