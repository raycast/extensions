import { WEB_URL } from "./api";
import { getTime } from "./tools";
import type { Platform, Post, SavedPost, UpdatePostInput } from "./types";

export interface Target {
  id: string;
  platform: Platform;
  username: string;
  status: string;
  failureReason: string | null;
  publishedUrl: string | null;
}

/** The accounts a post goes to. A draft keeps them apart, without a status. */
export function getTargets(post: Post): Target[] {
  if (post.status === "draft") {
    return (post.draftAccounts ?? []).map((account) => ({
      id: account.id,
      platform: account.platform,
      username: account.platformUsername ?? "",
      status: "draft",
      failureReason: null,
      publishedUrl: null,
    }));
  }
  return post.platforms.map((entry) => ({
    id: entry.id,
    platform: entry.platform,
    username: entry.platformUsername ?? "",
    status: entry.status,
    failureReason: entry.failureReason,
    publishedUrl: entry.platformMetadata?.publishedUrl ?? null,
  }));
}

/** Only a draft, or a post waiting on every account, can still change. */
export function isEditable(post: Post): boolean {
  return post.status === "draft" || post.platforms.every(({ status }) => status === "scheduled");
}

/** A post that is live somewhere can't be deleted from Postrippl. */
export function isDeletable(post: Post): boolean {
  return post.status === "draft" || post.platforms.every(({ status }) => status !== "published");
}

/** Whether the post has a time of its own: a draft may not. */
export function hasTime(post: Post): boolean {
  return post.status !== "draft" || post.hasDate === true;
}

/** Some accounts have a text of their own, which a new caption leaves as it is. */
export function hasOwnCaptions(post: Post): boolean {
  return post.platforms.some(({ caption }) => (caption ?? "") !== (post.caption ?? ""));
}

export function getPostUrl(post: Post): string {
  return isEditable(post) ? `${WEB_URL}/posts/${post.id}/edit` : `${WEB_URL}/posts`;
}

/** What happened to a post that was just saved, for a toast. */
export function describeSaved(saved: SavedPost, asked: "draft" | "schedule" | "now"): string {
  if (saved.status === "draft") {
    // A Contributor's posts wait for someone on the team to schedule them.
    return asked === "draft" ? "Draft saved" : "Sent to your team for approval";
  }
  return asked === "now" ? "Publishing now" : "Post scheduled";
}

/** Text as it is, not as Markdown. */
export function toMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]<>#+\-!|~]/g, "\\$&").replace(/\n/g, "  \n");
}

/**
 * What someone else changed since the post was opened, and that saving would
 * replace. Sending a draft out sends all of it, so there every change counts.
 */
export function findOvertaken(opened: Post, latest: Post, changes: UpdatePostInput): string[] {
  const toMs = (post: Post) => new Date(getTime(post) ?? 0).getTime();
  const isTouched = (field: keyof UpdatePostInput) => changes.schedule === true || changes[field] !== undefined;
  const overtaken = [
    isTouched("caption") && (opened.caption ?? "") !== (latest.caption ?? "") && "text",
    isTouched("scheduledFor") && toMs(opened) !== toMs(latest) && "time",
    changes.schedule === true && String(opened.mediaUrls ?? []) !== String(latest.mediaUrls ?? []) && "media",
  ];
  return overtaken.filter((part) => part !== false);
}
