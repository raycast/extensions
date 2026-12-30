import type { Account, CreatePostRequest, Post, PostStatus, SocialPlatform } from "@publishq/sdk";
import { unsupportedFiles } from "./media";
import { combineDateAndTime } from "./schedule";
import { buildTikTokSettings, TikTokCreatorInfo, TikTokFormValues, validateTikTok } from "./tiktok";

export type PostMode = "draft" | "schedule" | "now";

export interface PostFormValues extends TikTokFormValues {
  content: string;
  files: string[];
  accountIds: string[];
  mode: PostMode;
  scheduleDate: Date | null;
  scheduleTime: string;
}

export const MIN_SCHEDULE_LEAD_MS = 60_000;

export const PLATFORMS: SocialPlatform[] = [
  "TWITTER",
  "INSTAGRAM",
  "FACEBOOK",
  "LINKEDIN",
  "YOUTUBE",
  "TIKTOK",
  "THREADS",
  "BLUESKY",
];

export const POST_STATUSES: PostStatus[] = ["DRAFT", "SCHEDULED", "PUBLISHING", "PUBLISHED", "FAILED"];

export const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  TWITTER: "X",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  LINKEDIN: "LinkedIn",
  YOUTUBE: "YouTube",
  TIKTOK: "TikTok",
  THREADS: "Threads",
  BLUESKY: "Bluesky",
};

export const STATUS_LABELS: Record<PostStatus, string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  PUBLISHING: "Publishing",
  PUBLISHED: "Published",
  FAILED: "Failed",
};

export function platformLabel(platform: string): string {
  return PLATFORM_LABELS[platform as SocialPlatform] ?? platform;
}

export function accountDisplayName(account: Pick<Account, "platformName" | "platformUsername">): string {
  return account.platformName?.trim() || account.platformUsername;
}

export function tiktokAccountIds(accountIds: string[], accounts: Pick<Account, "id" | "platform">[]): string[] {
  const tiktok = new Set(accounts.filter((account) => account.platform === "TIKTOK").map((account) => account.id));
  return accountIds.filter((id) => tiktok.has(id));
}

export interface PostContext {
  accounts: Pick<Account, "id" | "platform">[];
  libraryMediaIds: string[];
  isVideo: boolean;
  tiktokCreatorInfo?: TikTokCreatorInfo;
}

export function scheduledAtFor(values: Pick<PostFormValues, "scheduleDate" | "scheduleTime">): Date | null {
  return values.scheduleDate ? combineDateAndTime(values.scheduleDate, values.scheduleTime) : null;
}

export function validatePostForm(
  values: PostFormValues,
  context: PostContext,
  now: Date = new Date(),
): Partial<Record<keyof PostFormValues, string>> {
  const errors: Partial<Record<keyof PostFormValues, string>> = {};
  if (!values.content.trim() && values.files.length === 0 && context.libraryMediaIds.length === 0) {
    errors.content = "Write something or attach media";
  }
  const unsupported = unsupportedFiles(values.files);
  if (unsupported.length > 0) {
    errors.files = `Not an image or video PublishQ accepts: ${unsupported.join(", ")}`;
  }
  if (values.accountIds.length === 0) {
    errors.accountIds = "Pick at least one account";
  }
  if (values.mode === "schedule") {
    const scheduledAt = scheduledAtFor(values);
    if (!scheduledAt) {
      errors.scheduleDate = "Pick a date";
    } else if (scheduledAt.getTime() < now.getTime() + MIN_SCHEDULE_LEAD_MS) {
      errors.scheduleTime = "Pick a time at least a minute from now";
    }
  }
  if (tiktokAccountIds(values.accountIds, context.accounts).length > 0) {
    Object.assign(errors, validateTikTok(values, context.tiktokCreatorInfo));
  }
  return errors;
}

/** No time saves a draft, publishNow publishes, and TikTok accounts carry their required settings. */
export function buildCreatePostRequest(
  values: PostFormValues,
  context: PostContext,
  uploadedMediaIds: string[] = [],
): CreatePostRequest {
  const tiktok = new Set(tiktokAccountIds(values.accountIds, context.accounts));
  const tiktokSettings =
    tiktok.size > 0 ? buildTikTokSettings(values, context.tiktokCreatorInfo, context.isVideo) : undefined;

  const body: CreatePostRequest = {
    content: values.content.trim(),
    accounts: values.accountIds.map((accountId) =>
      tiktok.has(accountId) && tiktokSettings ? { accountId, platformSpecificSettings: tiktokSettings } : { accountId },
    ),
  };
  const mediaIds = [...context.libraryMediaIds, ...uploadedMediaIds];
  if (mediaIds.length > 0) {
    body.mediaIds = mediaIds;
  }
  const scheduledAt = scheduledAtFor(values);
  if (values.mode === "schedule" && scheduledAt) {
    body.scheduledAt = scheduledAt.toISOString();
  }
  if (values.mode === "now") {
    body.publishNow = true;
  }
  return body;
}

export function postTitle(post: Pick<Post, "content" | "mediaIds">, maxLength = 80): string {
  const firstLine =
    post.content
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) ?? "";
  if (!firstLine) {
    return post.mediaIds?.length ? "Media post" : "Untitled post";
  }
  return firstLine.length > maxLength ? `${firstLine.slice(0, maxLength - 1).trimEnd()}…` : firstLine;
}

export function postDate(post: Pick<Post, "status" | "scheduledAt" | "publishedAt" | "createdAt">): Date {
  if (post.publishedAt) return new Date(post.publishedAt);
  if (post.scheduledAt && post.status !== "PUBLISHED") return new Date(post.scheduledAt);
  return new Date(post.createdAt);
}

export function canDeletePost(post: Pick<Post, "source" | "accounts">): boolean {
  if (post.source === "IMPORTED") return false;
  return post.accounts.every((account) => account.status !== "PUBLISHED" && account.status !== "PUBLISHING");
}

export function successMessage(mode: PostMode, accountCount: number): string {
  const accounts = accountCount === 1 ? "1 account" : `${accountCount} accounts`;
  if (mode === "now") return `Publishing to ${accounts}`;
  if (mode === "schedule") return `Scheduled for ${accounts}`;
  return "Draft saved";
}
