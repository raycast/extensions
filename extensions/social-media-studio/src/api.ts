import { getPreferenceValues } from "@raycast/api";

const API_URL = "https://api.so-me.studio";
export const APP_URL = "https://app.so-me.studio";

export type Account = {
  id: string;
  accountId: string;
  platform: string;
  accountName?: string | null;
  userName?: string | null;
};

export type Post = {
  id: string;
  text: string;
  socialMedia: string;
  postStatus: string;
  scheduledAt: string | null;
  shareUrl?: string | null;
};

type Page<T> = { data?: T[]; meta?: { hasNextPage?: boolean; totalPages?: number } };

/** The most pages read for one list (100 items each). */
const MAX_PAGES = 50;

/** Platforms that take a post with text only; the others need a picture or a video. */
export const TEXT_PLATFORMS = ["TWITTER", "LINKEDIN", "LINKEDIN_PAGE", "FACEBOOK", "THREADS", "BLUESKY", "MASTODON"];

const LABELS: Record<string, string> = {
  TWITTER: "X",
  LINKEDIN: "LinkedIn",
  LINKEDIN_PAGE: "LinkedIn Page",
  FACEBOOK: "Facebook",
  THREADS: "Threads",
  BLUESKY: "Bluesky",
  MASTODON: "Mastodon",
  INSTAGRAM: "Instagram",
  TIKTOK: "TikTok",
  YOUTUBE: "YouTube",
  PINTEREST: "Pinterest",
  GOOGLE_MY_BUSINESS: "Google Business",
  WORDPRESS: "WordPress",
  DEV_TO: "Dev.to",
  DRIBBBLE: "Dribbble",
  DISCORD: "Discord",
  SLACK: "Slack",
};

export function platformLabel(platform: string): string {
  return LABELS[platform] ?? platform;
}

export function accountLabel(account: Account): string {
  return `${platformLabel(account.platform)}: ${account.accountName || account.userName || account.accountId}`;
}

/** Calls the Social media studio REST API and throws the API's own message on failure. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const response = await fetch(`${API_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      "X-API-Key": apiKey,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    // Never follow a redirect: it could carry the X-API-Key header to another host.
    redirect: "error",
  });
  const raw = await response.text();
  let payload: unknown = null;
  try {
    payload = raw ? JSON.parse(raw) : null;
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const message = (payload as { message?: unknown } | null)?.message;
    const text = Array.isArray(message)
      ? message.join("; ")
      : typeof message === "string"
        ? message
        : raw.slice(0, 200);
    throw new Error(text || `HTTP ${response.status}`);
  }
  if (payload === null || typeof payload !== "object") {
    throw new Error(`Social media studio sent an unexpected answer (HTTP ${response.status}).`);
  }
  return payload as T;
}

/** Reads every page of a list endpoint. */
async function listAll<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const separator = path.includes("?") ? "&" : "?";
    const result = await api<Page<T>>(`${path}${separator}limit=100&page=${page}`);
    if (!Array.isArray(result.data)) {
      throw new Error("Social media studio sent a list in an unexpected shape.");
    }
    items.push(...result.data);
    const more = result.meta?.hasNextPage ?? result.data.length === 100;
    if (!more || result.data.length === 0) break;
  }
  return items;
}

export async function listAccounts(): Promise<Account[]> {
  return listAll<Account>("/v1/accounts");
}

export async function listScheduledPosts(): Promise<Post[]> {
  const posts = await listAll<Post>("/v1/posts?status=SCHEDULED");
  return posts.sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt)));
}

export async function createPost(input: { text: string; platform: string; accountId: string; scheduledAt?: Date }) {
  const post = await api<Post>("/v1/posts", {
    method: "POST",
    body: {
      text: input.text,
      socialMedia: input.platform,
      postType: "TEXT",
      accountId: input.accountId,
      ...(input.scheduledAt ? { scheduledAt: input.scheduledAt.toISOString() } : {}),
    },
  });
  if (!post?.id) throw new Error("Social media studio did not confirm the post.");
  return post;
}

export async function unschedulePost(id: string) {
  const post = await api<Post>(`/v1/posts/${encodeURIComponent(id)}/unschedule`, { method: "POST" });
  if (!post?.id) throw new Error("Social media studio did not confirm the change.");
  return post;
}
