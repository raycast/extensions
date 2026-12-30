import { Color, Icon, Image } from "@raycast/api";
import type { Account, PostStatus, SocialPlatform } from "@publishq/sdk";

const PLATFORM_ICONS: Record<SocialPlatform, string> = {
  TWITTER: "platform-twitter.svg",
  INSTAGRAM: "platform-instagram.svg",
  FACEBOOK: "platform-facebook.svg",
  LINKEDIN: "platform-linkedin.svg",
  YOUTUBE: "platform-youtube.svg",
  TIKTOK: "platform-tiktok.svg",
  THREADS: "platform-threads.svg",
  BLUESKY: "platform-bluesky.svg",
};

export function platformIcon(platform: string): Image.ImageLike {
  return PLATFORM_ICONS[platform as SocialPlatform] ?? Icon.Globe;
}

export function accountAvatar(account: Account): Image.ImageLike {
  const fallback = PLATFORM_ICONS[account.platform] ?? Icon.Person;
  return account.platformPicture
    ? { source: account.platformPicture, mask: Image.Mask.Circle, fallback }
    : platformIcon(account.platform);
}

export const STATUS_COLORS: Record<PostStatus, Color> = {
  DRAFT: Color.SecondaryText,
  SCHEDULED: Color.Blue,
  PUBLISHING: Color.Orange,
  PUBLISHED: Color.Green,
  FAILED: Color.Red,
};

const STATUS_ICONS: Record<PostStatus, Icon> = {
  DRAFT: Icon.Pencil,
  SCHEDULED: Icon.Calendar,
  PUBLISHING: Icon.Upload,
  PUBLISHED: Icon.CheckCircle,
  FAILED: Icon.ExclamationMark,
};

export function statusIcon(status: PostStatus): Image.ImageLike {
  return { source: STATUS_ICONS[status] ?? Icon.Circle, tintColor: STATUS_COLORS[status] };
}

export function workspaceIcon(color: string): Image.ImageLike {
  return { source: Icon.CircleFilled, tintColor: color };
}
