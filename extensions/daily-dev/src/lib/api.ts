import { authHeaders, handleRejectedToken } from "./auth";

export { authHeaders };

export const API_BASE = "https://api.daily.dev/public/v1";
export const TOKEN_SETTINGS_URL = "https://daily.dev/settings/api";

export interface Source {
  id: string;
  name: string;
  handle: string;
  image?: string | null;
}

export interface Author {
  id: string;
  name: string;
  image?: string | null;
  username?: string;
}

export interface Post {
  id: string;
  title: string;
  url: string;
  image?: string | null;
  summary?: string | null;
  type?: string | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  commentsPermalink: string;
  source?: Source | null;
  tags?: string[];
  readTime?: number | null;
  numUpvotes?: number | null;
  numComments?: number | null;
  author?: Author | null;
  bookmarkedAt?: string | null;
}

export interface PostsPage {
  data: Post[];
  pagination: { hasNextPage: boolean; cursor?: string | null };
}

export interface TrendTopic {
  tag: string;
  multiple: number;
  broad?: boolean;
  note?: string;
}

export interface Trends {
  weekStart: string;
  weekEnd: string;
  markdown: string;
  risingTopics: TrendTopic[];
  coolingTopics: TrendTopic[];
  updatedAt?: string;
}

export class DailyDevError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "DailyDevError";
  }
}

export async function parseResponse<T>(response: Response): Promise<T> {
  if (response.ok) {
    return (await response.json()) as T;
  }
  let detail = "";
  try {
    const body = (await response.json()) as { message?: string; error?: string };
    detail = body.message ?? body.error ?? "";
  } catch {
    // The body was not JSON; fall back to the status text.
  }
  if (response.status === 401) {
    const type = await handleRejectedToken();
    throw new DailyDevError(
      type === "oauth"
        ? "Your daily.dev sign-in has expired. Open the command again to sign in."
        : "daily.dev did not accept your personal access token. Check it in the extension settings, or remove it to sign in instead.",
      response.status,
    );
  }
  if (response.status === 403) {
    throw new DailyDevError(
      detail || "daily.dev refused this request. Check that your account has API access at daily.dev/settings/api.",
      response.status,
    );
  }
  if (response.status === 429) {
    throw new DailyDevError(
      detail || "You reached the daily.dev API limit. Free accounts get 200 requests a month; Plus has no monthly cap.",
      response.status,
    );
  }
  throw new DailyDevError(detail || `daily.dev returned ${response.status} ${response.statusText}`, response.status);
}

/** Errors from the API already read well; anything else is a network failure before daily.dev answered. */
export function errorMessage(error: Error): string {
  if (error instanceof DailyDevError) return error.message;
  return `Could not reach daily.dev. Check your connection and try again. (${error.message})`;
}

export function postsUrl(path: string, params: Record<string, string | number | undefined>, cursor?: string | null) {
  const url = new URL(`${API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  if (cursor) url.searchParams.set("cursor", cursor);
  return url.toString();
}

export async function bookmarkPost(postId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/bookmarks/`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ postIds: [postId] }),
  });
  await parseResponse<unknown>(response);
}

export async function removeBookmark(postId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/bookmarks/${encodeURIComponent(postId)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  // 404 means the bookmark is already gone, which is the outcome the user asked for.
  if (response.status === 204 || response.status === 404) return;
  await parseResponse<unknown>(response);
}
