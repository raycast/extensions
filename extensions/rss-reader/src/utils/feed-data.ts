import { Cache, LocalStorage, type Image } from "@raycast/api";
import { createHash } from "node:crypto";
import { TextDecoder } from "node:util";
import { storyParser, type StoryItem } from "./rss";

const feedCache = new Cache({ namespace: "feed-articles" });
const CACHE_TTL_MS = 5 * 60_000;
const STORY_READ_HISTORY_KEY = "storyLastRead";

type FeedArticles = {
  items: StoryItem[];
  responseUrl: string;
  fetchedAt: number;
};

export interface Feed {
  url: string;
  title: string;
  link?: string;
  icon: Image.ImageLike;
  originalTitle?: string;
  /** IANA time zone for this feed's dates that have none; local time when unset. */
  timeZone?: string;
}

export async function getFeeds(): Promise<Feed[]> {
  const storedFeeds = await LocalStorage.getItem<string>("feeds");
  return JSON.parse(storedFeeds ?? "[]");
}

export async function getStoryReadHistory(): Promise<Record<string, number>> {
  const storedHistory = await LocalStorage.getItem<string>(STORY_READ_HISTORY_KEY);
  return JSON.parse(storedHistory ?? "{}");
}

export async function markStoryAsRead(guid: string, lastRead = Date.now()): Promise<number> {
  const history = await getStoryReadHistory();
  history[guid] = lastRead;
  await LocalStorage.setItem(STORY_READ_HISTORY_KEY, JSON.stringify(history));
  return lastRead;
}

function getFeedBaseUrl(url: string): string {
  const base = new URL(url);
  base.username = "";
  base.password = "";
  base.search = "";
  base.hash = "";
  return base.href;
}

function getCachedFeed(key: string): FeedArticles | undefined {
  try {
    const entry = feedCache.get(key);
    if (!entry) return undefined;

    const cached: FeedArticles = JSON.parse(entry);
    const responseUrl = getFeedBaseUrl(cached.responseUrl);
    if (cached.responseUrl !== responseUrl) {
      cached.responseUrl = responseUrl;
      feedCache.set(key, JSON.stringify(cached));
    }
    return cached;
  } catch {
    return undefined;
  }
}

export async function loadFeedArticles(
  url: string,
  {
    refresh = false,
    timeout = 60_000,
    allowStale = false,
  }: {
    refresh?: boolean;
    timeout?: number;
    allowStale?: boolean;
  } = {},
): Promise<FeedArticles & { isStale?: boolean }> {
  const key = createHash("sha256").update(url).digest("hex");
  const fetchedAt = Date.now();
  const cached = getCachedFeed(key);
  if (!refresh && cached && fetchedAt - cached.fetchedAt < CACHE_TTL_MS) return cached;

  let result: FeedArticles;
  try {
    result = { ...(await fetchFeedArticles(url, timeout)), fetchedAt };
  } catch (error) {
    if (allowStale && cached) return { ...cached, isStale: true };
    throw error;
  }

  if ((getCachedFeed(key)?.fetchedAt ?? 0) <= fetchedAt) {
    feedCache.set(key, JSON.stringify(result));
  }
  return result;
}

async function fetchFeedArticles(url: string, timeout: number) {
  const requestUrl = new URL(url);
  const headers = new Headers({ Accept: "application/rss+xml", "User-Agent": "rss-parser" });
  if (requestUrl.username || requestUrl.password) {
    const credentials = `${decodeURIComponent(requestUrl.username)}:${decodeURIComponent(requestUrl.password)}`;
    headers.set("Authorization", `Basic ${Buffer.from(credentials).toString("base64")}`);
    requestUrl.username = "";
    requestUrl.password = "";
  }

  const response = await fetch(requestUrl, { headers, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`Feed returned HTTP ${response.status}`);

  const contentType = response.headers.get("content-type");
  const charset = contentType?.match(/\bcharset\s*=\s*["']?([^\s;"']+)/i)?.[1];
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset);
  } catch {
    decoder = new TextDecoder();
  }
  const { items } = await storyParser.parseString(decoder.decode(await response.arrayBuffer()));
  return { items, responseUrl: getFeedBaseUrl(response.url) };
}
