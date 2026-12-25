import { Icon, type Image } from "@raycast/api";

import { PLATFORM, type Connection, type Platform } from "./types";

/** Display name per platform. */
const PLATFORM_INFO: Record<Platform, { name: string }> = {
  [PLATFORM.Instagram]: { name: "Instagram" },
  [PLATFORM.TikTok]: { name: "TikTok" },
  [PLATFORM.YouTube]: { name: "YouTube" },
  [PLATFORM.Facebook]: { name: "Facebook" },
  [PLATFORM.Snapchat]: { name: "Snapchat" },
  [PLATFORM.Pinterest]: { name: "Pinterest" },
  [PLATFORM.Threads]: { name: "Threads" },
  [PLATFORM.Twitter]: { name: "X" },
  [PLATFORM.Bluesky]: { name: "Bluesky" },
  [PLATFORM.LinkedIn]: { name: "LinkedIn" },
  [PLATFORM.Reddit]: { name: "Reddit" },
  [PLATFORM.Telegram]: { name: "Telegram" },
  [PLATFORM.Mastodon]: { name: "Mastodon" },
  [PLATFORM.Discord]: { name: "Discord" },
  [PLATFORM.Tumblr]: { name: "Tumblr" },
  [PLATFORM.Pixelfed]: { name: "Pixelfed" },
  [PLATFORM.GoogleBusiness]: { name: "Google Business Profile" },
  [PLATFORM.Dailymotion]: { name: "Dailymotion" },
  [PLATFORM.WordPress]: { name: "WordPress" },
  [PLATFORM.WhatsApp]: { name: "WhatsApp" },
  [PLATFORM.Ghost]: { name: "Ghost" },
  [PLATFORM.Blogger]: { name: "Blogger" },
  [PLATFORM.Vimeo]: { name: "Vimeo" },
};

export function platformName(platform: string): string {
  return PLATFORM_INFO[platform as Platform]?.name ?? platform;
}

/** The platform's logo from assets/platforms/<platform>.png (one per PLATFORM value). */
export function platformIcon(platform: string): Image.ImageLike {
  return platform in PLATFORM_INFO ? { source: `platforms/${platform}.png` } : Icon.Circle;
}

/** "Instagram (@acme)" style label for a connected account. */
export function connectionLabel(connection: Pick<Connection, "platform" | "display_name">): string {
  const name = platformName(connection.platform);
  return connection.display_name ? `${name}: ${connection.display_name}` : name;
}

export const CONTENT_KIND = { Video: "video", Image: "image", Text: "text" } as const;
export type ContentKind = (typeof CONTENT_KIND)[keyof typeof CONTENT_KIND];

const { Video, Image: Img, Text } = CONTENT_KIND;

/**
 * What each platform can post, mirroring PLATFORM_CONTENT_SUPPORT in the app
 * (src/types/platforms.ts). The API marks a post failed when its platform
 * can't take the content, so Create Post leaves those accounts out instead.
 */
const CONTENT_SUPPORT: Record<Platform, readonly ContentKind[]> = {
  [PLATFORM.Instagram]: [Video, Img],
  [PLATFORM.TikTok]: [Video, Img],
  [PLATFORM.YouTube]: [Video],
  [PLATFORM.Facebook]: [Video, Img, Text],
  [PLATFORM.Snapchat]: [Video, Img],
  [PLATFORM.Pinterest]: [Video, Img],
  [PLATFORM.Threads]: [Video, Img, Text],
  [PLATFORM.Twitter]: [Video, Img, Text],
  [PLATFORM.Bluesky]: [Video, Img, Text],
  [PLATFORM.LinkedIn]: [Video, Img, Text],
  [PLATFORM.Reddit]: [Video, Img, Text],
  [PLATFORM.Telegram]: [Video, Img, Text],
  [PLATFORM.Mastodon]: [Video, Img, Text],
  [PLATFORM.Discord]: [Video, Img, Text],
  [PLATFORM.Tumblr]: [Video, Img, Text],
  [PLATFORM.Pixelfed]: [Video, Img],
  [PLATFORM.GoogleBusiness]: [Img, Text],
  [PLATFORM.Dailymotion]: [Video],
  [PLATFORM.WordPress]: [Video, Img, Text],
  [PLATFORM.WhatsApp]: [Video, Img, Text],
  [PLATFORM.Ghost]: [Video, Img, Text],
  [PLATFORM.Blogger]: [Img, Text],
  [PLATFORM.Vimeo]: [Video],
};

/** Whether the platform can post this kind of content (unknown platforms get the benefit of the doubt). */
export function supportsContent(platform: string, kind: ContentKind): boolean {
  return CONTENT_SUPPORT[platform as Platform]?.includes(kind) ?? true;
}

/** Platforms whose post needs a title; the caption's first line is used when none is given. */
export const TITLE_PLATFORMS: Partial<Record<Platform, number>> = {
  [PLATFORM.YouTube]: 100,
  [PLATFORM.Reddit]: 300,
};

/** Platforms that read a title when one is given. */
export const OPTIONAL_TITLE_PLATFORMS: readonly string[] = [
  PLATFORM.Pinterest,
  PLATFORM.Tumblr,
  PLATFORM.WordPress,
  PLATFORM.Ghost,
  PLATFORM.Blogger,
];

/** Platforms that ignore the caption and read title + description instead, so the caption is sent as the description when none is given. */
export const CAPTION_AS_DESCRIPTION_PLATFORMS: readonly string[] = [PLATFORM.YouTube];

/** Platforms that read a separate long-form description (the post body on blogs). */
export const DESCRIPTION_PLATFORMS: readonly string[] = [
  PLATFORM.YouTube,
  PLATFORM.Pinterest,
  PLATFORM.Tumblr,
  PLATFORM.Reddit,
  PLATFORM.WordPress,
  PLATFORM.Ghost,
  PLATFORM.Blogger,
];
