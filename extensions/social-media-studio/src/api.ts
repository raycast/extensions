import { openAsBlob } from "node:fs";
import { basename } from "node:path";
import { getPreferenceValues } from "@raycast/api";
import { mediaType, postTypeFor } from "./format";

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
  failureReason?: string | null;
  socialAccount?: { accountName?: string | null } | null;
};

export type Conversation = {
  id: string;
  platform: string;
  threadType: "message" | "comment" | "mention" | "share";
  threadStatus: "resolved" | "unresolved" | "archived";
  isSeen: boolean;
  senderName?: string | null;
  pageName?: string | null;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  updatedAt: string;
};

export type Message = {
  id: string;
  message?: string | null;
  direction: "incoming" | "outgoing";
  senderName?: string | null;
  timestamp: string;
  deleted?: boolean;
  attachments?: { type?: string }[] | null;
};

export type SavedReply = { id: string; name?: string | null; text?: string | null };

export type Counts = { failedPosts: number; unreadMessages: number | null; unreadComments: number | null };

type Metric = { current: number; previous: number | null };

export type Metrics = {
  reach: Metric | null;
  views: Metric | null;
  engagement: Metric | null;
  followerGain: Metric | null;
  posts: Metric;
  followers?: number | null;
};

export type Overview = {
  totals: Omit<Metrics, "followers">;
  accounts: {
    id: string;
    platform: string;
    name: string;
    status: "ready" | "preparing" | "reconnect" | "error";
    metrics: Omit<Metrics, "posts">;
    posts: Metric;
  }[];
  pending: number;
};

/** A picture or video in the media library, ready for any number of posts. */
export type UploadedFile = { fileId: string; fileSrc: string; mimetype: string };

export type Page<T> = { data?: T[]; meta?: { hasNextPage?: boolean; totalPages?: number; total?: number } };

/** The most pages read for one list (100 items each). */
const MAX_PAGES = 50;

/** Platforms that take a post with text only; the others need a picture or a video. */
export const TEXT_PLATFORMS = ["TWITTER", "LINKEDIN", "LINKEDIN_PAGE", "FACEBOOK", "THREADS", "BLUESKY", "MASTODON"];

/** Networks this extension posts to. Instagram needs a picture or a video. */
export const POST_PLATFORMS = [...TEXT_PLATFORMS, "INSTAGRAM"];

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

export async function listFailedPosts(): Promise<Post[]> {
  const posts = await listAll<Post>("/v1/posts?status=FAILED");
  return posts.sort((a, b) => String(b.scheduledAt).localeCompare(String(a.scheduledAt)));
}

/** Uploads pictures and videos to the media library. One upload serves every post that uses it. */
export async function uploadMedia(paths: string[]): Promise<UploadedFile[]> {
  if (paths.length === 0) return [];
  const files = await Promise.all(
    paths.map(async (path) => {
      const mimetype = mediaType(path);
      if (!mimetype) throw new Error(`${basename(path)} is not a picture or video this extension can upload.`);
      return { filename: basename(path), mimetype, blob: await openAsBlob(path, { type: mimetype }) };
    }),
  );
  const slots = await api<{ fileId: string; uploadUrl: string; fileSrc: string }[]>("/v1/media/presign-upload", {
    method: "POST",
    body: { files: files.map(({ filename, mimetype, blob }) => ({ filename, mimetype, size: blob.size })) },
  });
  for (const [index, { filename, mimetype, blob }] of files.entries()) {
    // The upload address is signed for this type. It is not our API: no API key goes along.
    const response = await fetch(slots[index].uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": mimetype },
      body: blob,
    });
    if (!response.ok) throw new Error(`${filename} could not be uploaded (HTTP ${response.status}).`);
  }
  return slots.map(({ fileId, fileSrc }, index) => ({ fileId, fileSrc, mimetype: files[index].mimetype }));
}

type PostInput = { text: string; account: Account; files?: UploadedFile[]; scheduledAt?: Date };

export async function createPost({ text, account, files = [], scheduledAt }: PostInput) {
  const post = await api<Post>("/v1/posts", {
    method: "POST",
    body: {
      text,
      socialMedia: account.platform,
      postType: postTypeFor(
        account.platform,
        files.map((file) => file.mimetype),
      ),
      accountId: account.accountId,
      ...(files.length ? { fileIds: files.map((file) => file.fileId) } : {}),
      ...(scheduledAt ? { scheduledAt: scheduledAt.toISOString() } : {}),
    },
  });
  if (!post?.id) throw new Error("Social media studio did not confirm the post.");
  return post;
}

/** Saves a draft. Without an account it waits in the app until one is chosen. */
export async function createDraft({ text, account, files = [] }: { text: string } & Partial<PostInput>) {
  const draft = await api<{ id: string }>("/v1/drafts", {
    method: "POST",
    body: {
      text,
      ...(account
        ? {
            socialMedia: account.platform,
            accountId: account.accountId,
            postType: postTypeFor(
              account.platform,
              files.map((file) => file.mimetype),
            ),
          }
        : {}),
      ...(files.length ? { metaData: { mediaUrls: files.map((file) => file.fileSrc) } } : {}),
    },
  });
  if (!draft?.id) throw new Error("Social media studio did not confirm the draft.");
  return draft;
}

export async function updatePost(id: string, changes: { text?: string; scheduledAt?: Date }) {
  return api<Post>(`/v1/posts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { text: changes.text, scheduledAt: changes.scheduledAt?.toISOString() },
  });
}

export async function unschedulePost(id: string) {
  const post = await api<Post>(`/v1/posts/${encodeURIComponent(id)}/unschedule`, { method: "POST" });
  if (!post?.id) throw new Error("Social media studio did not confirm the change.");
  return post;
}

export async function retryPost(id: string) {
  return api<Post>(`/v1/posts/${encodeURIComponent(id)}/retry`, { method: "POST" });
}

export async function listConversations(unread: boolean, page: number): Promise<Page<Conversation>> {
  return api<Page<Conversation>>(`/v1/inbox/conversations?limit=50&page=${page}${unread ? "&unread=true" : ""}`);
}

/** The latest messages, newest first. The API sends the oldest first, so a long conversation needs its last page. */
export async function listLatestMessages(id: string): Promise<Message[]> {
  const read = (page: number) =>
    api<Page<Message>>(`/v1/inbox/conversations/${encodeURIComponent(id)}/messages?limit=100&page=${page}`);
  const first = await read(1);
  const last = first.meta?.totalPages ?? 1;
  let messages = first.data ?? [];
  if (last > 1) {
    const newest = (await read(last)).data ?? [];
    // A last page with a few messages only: the page before it goes along, never an older one, which would leave a gap.
    const before = newest.length >= 20 ? [] : last === 2 ? messages : ((await read(last - 1)).data ?? []);
    messages = [...before, ...newest];
  }
  return messages.reverse().slice(0, 50);
}

export async function replyToConversation(id: string, message: string) {
  return api(`/v1/inbox/conversations/${encodeURIComponent(id)}/reply`, { method: "POST", body: { message } });
}

export async function updateConversation(id: string, changes: { threadStatus?: string; isSeen?: boolean }) {
  return api(`/v1/inbox/conversations/${encodeURIComponent(id)}`, { method: "PATCH", body: changes });
}

export async function listSavedReplies(): Promise<SavedReply[]> {
  const replies = await listAll<SavedReply>("/v1/inbox/saved-replies");
  return replies.filter((reply) => reply.text?.trim());
}

/** The numbers of the menu bar. This call does not use up the plan's monthly API calls. */
export async function getCounts(): Promise<Counts> {
  return api<Counts>("/v1/counts");
}

export async function getOverview(range: { startDate: string; endDate: string }): Promise<Overview> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return api<Overview>(`/v1/analytics/overview?${new URLSearchParams({ ...range, timezone })}`);
}
