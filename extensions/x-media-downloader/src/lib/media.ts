import axios from "axios";

import type { ParsedTweet } from "./tweet-url";

export type MediaKind = "image" | "video" | "gif";

export type MediaFilter = "all" | "images" | "videos";

export interface TweetMedia {
  kind: MediaKind;
  url: string;
  extension: string;
}

interface VxTwitterMedia {
  url: string;
  type: MediaKind;
}

interface VxTwitterResponse {
  media_extended?: VxTwitterMedia[];
}

const IMAGE_FORMATS = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif"]);

export async function fetchTweetMedia(parsed: ParsedTweet, signal?: AbortSignal): Promise<TweetMedia[]> {
  const { data } = await axios.get<VxTwitterResponse>(
    `https://api.vxtwitter.com/${encodeURIComponent(parsed.username)}/status/${parsed.tweetId}`,
    { timeout: 15000, signal },
  );
  return toTweetMedia(data.media_extended ?? []);
}

export function toTweetMedia(items: VxTwitterMedia[]): TweetMedia[] {
  return items.flatMap((item): TweetMedia[] => {
    if (item.type === "image") return [originalImage(item.url)];
    if (item.type === "video" || item.type === "gif") return [{ kind: item.type, url: item.url, extension: "mp4" }];
    return [];
  });
}

export function filterMedia(media: TweetMedia[], filter: MediaFilter): TweetMedia[] {
  if (filter === "images") return media.filter((item) => item.kind === "image");
  if (filter === "videos") return media.filter((item) => item.kind !== "image");
  return media;
}

export function describeMedia(media: TweetMedia[]): string {
  const images = media.filter((item) => item.kind === "image").length;
  const videos = media.length - images;
  const parts = [plural(images, "image"), plural(videos, "video")].filter(Boolean);
  return parts.join(" and ") || "nothing";
}

function plural(count: number, noun: string): string {
  if (count === 0) return "";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function originalImage(imageUrl: string): TweetMedia {
  const url = new URL(imageUrl);
  const extensionMatch = url.pathname.match(/\.(\w+)$/);
  const extension =
    [url.searchParams.get("format"), extensionMatch?.[1]]
      .map((format) => format?.toLowerCase())
      .find((format) => format && IMAGE_FORMATS.has(format)) ?? "jpg";
  if (extensionMatch) url.pathname = url.pathname.slice(0, -extensionMatch[0].length);
  url.searchParams.set("format", extension);
  url.searchParams.set("name", "orig");
  return { kind: "image", url: url.toString(), extension };
}
