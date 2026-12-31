import type { Image } from "@raycast/api";
import type { Platform, TikTokPrivacy, YouTubeVisibility } from "./types";

const PLATFORM_NAMES: Record<Platform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  x: "X",
  facebook: "Facebook",
  threads: "Threads",
  pinterest: "Pinterest",
  bluesky: "Bluesky",
  discord: "Discord",
};

export const TIKTOK_PRIVACY: { value: TikTokPrivacy; title: string }[] = [
  { value: "PUBLIC_TO_EVERYONE", title: "Everyone" },
  { value: "FOLLOWER_OF_CREATOR", title: "Followers" },
  { value: "MUTUAL_FOLLOW_FRIENDS", title: "Friends (Followers You Follow Back)" },
  { value: "SELF_ONLY", title: "Only Me" },
];

export const YOUTUBE_VISIBILITY: Record<YouTubeVisibility, string> = {
  public: "Everyone",
  unlisted: "People With the Link",
  private: "Only Me",
};

export function getPlatformName(platform: Platform): string {
  return PLATFORM_NAMES[platform] ?? platform;
}

/** Raycast swaps in the `@dark` file by itself where there is one. */
export function getPlatformIcon(platform: Platform): Image.ImageLike {
  return { source: `platforms/${platform}.png` };
}

/** "Instagram, TikTok and X", each platform once. */
export function joinPlatforms(platforms: Platform[]): string {
  const names = [...new Set(platforms)].map(getPlatformName);
  return new Intl.ListFormat("en-US", { type: "conjunction" }).format(names);
}
