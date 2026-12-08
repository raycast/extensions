import axios from "axios";
import { open, unlink } from "node:fs/promises";
import { parse, resolve } from "node:path";
import { pipeline } from "node:stream/promises";

const TWEET_HOSTS = new Set([
  "x.com",
  "www.x.com",
  "mobile.x.com",
  "twitter.com",
  "www.twitter.com",
  "mobile.twitter.com",
]);

export interface ParsedTweet {
  username: string;
  tweetId: string;
}

export function parseTweetUrl(input: string | null | undefined): ParsedTweet | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  if (!TWEET_HOSTS.has(url.hostname.toLowerCase())) return null;

  const match = url.pathname.match(/^\/([^/]+)\/status\/(\d+)/i);
  if (!match) return null;

  return { username: match[1], tweetId: match[2] };
}

export type MediaKind = "image" | "video" | "gif";
export type MediaFilter = "all" | "images" | "videos";

interface TweetMedia {
  kind: MediaKind;
  url: string;
  extension: string;
}

interface VxTwitterResponse {
  media_extended?: { url: string; type: string }[];
}

const IMAGE_FORMATS = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif"]);

export async function fetchTweetMedia(parsed: ParsedTweet, filter: MediaFilter): Promise<TweetMedia[]> {
  const { data } = await axios.get<VxTwitterResponse>(
    `https://api.vxtwitter.com/${encodeURIComponent(parsed.username)}/status/${parsed.tweetId}`,
    { timeout: 15000 },
  );
  return (data.media_extended ?? []).flatMap(({ type, url }): TweetMedia[] => {
    if (type === "image" && filter !== "videos") {
      const imageUrl = new URL(url);
      const extensionMatch = imageUrl.pathname.match(/\.(\w+)$/);
      const extension =
        [imageUrl.searchParams.get("format"), extensionMatch?.[1]]
          .map((format) => format?.toLowerCase())
          .find((format) => format && IMAGE_FORMATS.has(format)) ?? "jpg";
      if (extensionMatch) imageUrl.pathname = imageUrl.pathname.slice(0, -extensionMatch[0].length);
      imageUrl.searchParams.set("format", extension);
      imageUrl.searchParams.set("name", "orig");
      return [{ kind: type, url: imageUrl.toString(), extension }];
    }
    if ((type === "video" || type === "gif") && filter !== "images") {
      return [{ kind: type, url, extension: "mp4" }];
    }
    return [];
  });
}

export interface FilenameVars {
  username: string;
  tweetId: string;
  index: number;
  date: string;
}

export function formatFilename(template: string, vars: FilenameVars): string {
  const replaced = template.replace(/\{(\w+)\}/g, (_, key: string) => {
    switch (key) {
      case "username":
        return vars.username;
      case "tweetId":
        return vars.tweetId;
      case "index":
        return String(vars.index);
      case "date":
        return vars.date;
      default:
        return "";
    }
  });
  return sanitizeFilename(replaced) || sanitizeFilename(`${vars.username}_${vars.tweetId}`);
}

function sanitizeFilename(name: string): string {
  // eslint-disable-next-line no-control-regex
  const controlAndReserved = /[\\/:*?"<>|\x00-\x1f]/g;
  return name.replace(controlAndReserved, "_").trim().slice(0, 200);
}

export async function downloadMediaFile(
  url: string,
  destination: string,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const { path, file } = await reserveUniqueFile(destination);
  try {
    const response = await axios.get(url, {
      responseType: "stream",
      onDownloadProgress: (event) => {
        if (onProgress && typeof event.progress === "number") {
          onProgress(event.progress);
        }
      },
    });
    await pipeline(response.data, file.createWriteStream());
    return path;
  } catch (error) {
    await file.close().catch(() => {});
    await unlink(path).catch(() => {});
    throw error;
  }
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function reserveUniqueFile(target: string) {
  const { dir, name, ext } = parse(target);
  for (let i = 1; i < 1000; i++) {
    const path = i === 1 ? target : resolve(dir, `${name} (${i})${ext}`);
    try {
      return { path, file: await open(path, "wx") };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  throw new Error(`Too many duplicate files for: ${target}`);
}
