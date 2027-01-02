import { createHash } from "node:crypto";
import { getPreferenceValues } from "@raycast/api";
import type {
  Account,
  CreatePostInput,
  MediaUpload,
  Post,
  PostFilter,
  PostPage,
  SavedPost,
  UpdatePostInput,
} from "./types";

export const WEB_URL = "https://postrippl.com";
const API_URL = `${WEB_URL}/api/v1`;

/** The most posts the API returns at once. */
const PAGE_SIZE = 50;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function getApiKey(): string {
  return getPreferenceValues<Preferences>().apiKey.trim();
}

/**
 * Tells one API key from another without holding it. What a command keeps
 * between runs goes under it, so a new key never shows the last one's posts.
 */
export function getCacheScope(): string {
  return createHash("sha256").update(getApiKey()).digest("hex").slice(0, 16);
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const body = (await response.json().catch(() => undefined)) as unknown;
  if (response.ok && body !== undefined) {
    return body as T;
  }
  if (response.status === 401) {
    throw new ApiError("This API key doesn't work. Create a new one in Postrippl, under Settings, then API.", 401);
  }
  const message = (body as { error?: unknown } | undefined)?.error;
  throw new ApiError(
    typeof message === "string" ? message : `Postrippl answered with an error (${response.status}).`,
    response.status,
  );
}

export function listAccounts(): Promise<Account[]> {
  return request("/accounts");
}

/** One page of posts, newest first. */
export function listPosts(filter: PostFilter, cursor?: string, limit = PAGE_SIZE): Promise<PostPage> {
  const query = new URLSearchParams({ filter, limit: String(limit) });
  if (cursor) {
    query.set("cursor", cursor);
  }
  return request(`/posts?${query}`);
}

/**
 * Every scheduled post, the next one to go out first. The API lists the
 * furthest ahead first, so the next one is on the last page.
 */
export async function listUpcomingPosts(): Promise<Post[]> {
  const posts: Post[] = [];
  let cursor: string | undefined;
  do {
    const page = await listPosts("scheduled", cursor);
    posts.push(...page.posts);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return posts.reverse();
}

export function getPost(postId: string): Promise<Post> {
  return request(`/posts/${encodeURIComponent(postId)}`);
}

export function createPost(input: CreatePostInput): Promise<SavedPost> {
  return request("/posts", { method: "POST", body: input });
}

export function updatePost(postId: string, changes: UpdatePostInput): Promise<SavedPost> {
  return request(`/posts/${encodeURIComponent(postId)}`, { method: "PATCH", body: changes });
}

export function deletePost(postId: string): Promise<{ deleted: boolean }> {
  return request(`/posts/${encodeURIComponent(postId)}`, { method: "DELETE" });
}

export function getLimits(targetTime?: string): Promise<Record<string, unknown>> {
  return request(`/limits${targetTime ? `?${new URLSearchParams({ targetTime })}` : ""}`);
}

export async function requestUploads(files: { name: string; type: string; size: number }[]): Promise<MediaUpload[]> {
  const { uploads } = await request<{ uploads: MediaUpload[] }>("/media/uploads", { method: "POST", body: { files } });
  return uploads;
}
