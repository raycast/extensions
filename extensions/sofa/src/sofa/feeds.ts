/**
 * Downloads the SOFA v2 feeds and keeps them in Raycast's cache. SOFA rebuilds its feeds a few times a day,
 * so a cached copy is used for an hour; when a download fails the old copy is kept.
 */
import { Cache } from "@raycast/api";
import { PLATFORMS, Platform } from "./platforms";
import { PlatformId, RawFeed, RawFeeds } from "./types";

const BASE_URL = "https://sofafeed.macadmins.io/v2";
const MAX_AGE_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 20_000;
const USER_AGENT = "Raycast-SOFA-Extension/1.0";

export const SOFA_WEBSITE = "https://sofa.macadmins.io";

const cache = new Cache();

interface CachedFeed {
  fetchedAt: number;
  feed: RawFeed;
}

export interface FeedError {
  platform: PlatformId;
  message: string;
}

export interface LoadResult {
  feeds: RawFeeds;
  /** Feeds that could not be downloaded; an older copy may still be in `feeds`. */
  errors: FeedError[];
  /** When the oldest feed in `feeds` was downloaded */
  fetchedAt?: number;
  /** False when every feed came from the cache, so nothing needs to be rebuilt */
  changed: boolean;
}

function cacheKey(platform: PlatformId): string {
  return `feed.v2.${platform}`;
}

function readCached(platform: PlatformId): CachedFeed | undefined {
  const text = cache.get(cacheKey(platform));
  if (!text) return undefined;
  try {
    const cached = JSON.parse(text) as CachedFeed;
    return typeof cached.fetchedAt === "number" && cached.feed ? cached : undefined;
  } catch {
    return undefined;
  }
}

async function download(platform: Platform): Promise<RawFeed> {
  const response = await fetch(`${BASE_URL}/${platform.feed}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const feed = (await response.json()) as RawFeed;
  if (!feed || !Array.isArray(feed.OSVersions ?? feed.AppVersions)) {
    throw new Error("The feed has an unexpected format");
  }
  return feed;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError") return "Timed out";
    // Node's fetch hides the reason of a network error in `cause`.
    const cause = (error as { cause?: { code?: string; message?: string } }).cause;
    return cause?.code ?? cause?.message ?? error.message;
  }
  return String(error);
}

/** What is in the cache, without any network access. Used to show something immediately. */
export function readCachedFeeds(): LoadResult {
  const feeds: RawFeeds = {};
  let fetchedAt: number | undefined;
  for (const platform of PLATFORMS) {
    const cached = readCached(platform.id);
    if (!cached) continue;
    feeds[platform.id] = cached.feed;
    fetchedAt = Math.min(fetchedAt ?? cached.fetchedAt, cached.fetchedAt);
  }
  return { feeds, errors: [], fetchedAt, changed: false };
}

/** Feeds from the cache where it is fresh, otherwise from the network. `force` skips the cache. */
export async function loadFeeds(options: { force?: boolean } = {}): Promise<LoadResult> {
  const now = Date.now();
  const result: LoadResult = { feeds: {}, errors: [], changed: false };

  await Promise.all(
    PLATFORMS.map(async (platform) => {
      const cached = readCached(platform.id);
      let entry = cached;
      if (options.force || !cached || now - cached.fetchedAt > MAX_AGE_MS) {
        try {
          const feed = await download(platform);
          entry = { fetchedAt: Date.now(), feed };
          cache.set(cacheKey(platform.id), JSON.stringify(entry));
          // An unchanged feed keeps its hash; then the views need no rebuild.
          if (!cached || !feed.UpdateHash || cached.feed.UpdateHash !== feed.UpdateHash) result.changed = true;
        } catch (error) {
          result.errors.push({ platform: platform.id, message: errorMessage(error) });
        }
      }
      if (entry) {
        result.feeds[platform.id] = entry.feed;
        result.fetchedAt = Math.min(result.fetchedAt ?? entry.fetchedAt, entry.fetchedAt);
      }
    }),
  );

  // Promise.all finishes in network order; report the errors in platform order.
  const order = PLATFORMS.map((platform) => platform.id);
  result.errors.sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform));
  return result;
}
