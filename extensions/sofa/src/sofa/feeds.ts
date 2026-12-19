/**
 * Downloads the SOFA v2 feeds and keeps them in Raycast's cache.
 *
 * SOFA is community-run and asks its users to fetch politely (https://sofa.macadmins.io/feed/): at most once
 * an hour this asks for index.json, a small file with a content hash per feed, and downloads only the feeds
 * whose hash changed. Downloads send the ETag of the cached copy, so an unchanged feed costs a 304. When a
 * download fails the old copy is kept.
 */
import { Cache } from "@raycast/api";
import { PLATFORMS, Platform } from "./platforms";
import { PlatformId, RawFeed, RawFeeds, RawSummary } from "./types";

const BASE_URL = "https://sofafeed.macadmins.io/v2";
/** How long the cache is used without asking SOFA whether anything changed. */
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
/** Without index.json there are no hashes to compare; then a feed is fetched again after its max-age. */
const MAX_AGE_MS = 4 * 60 * 60 * 1000;
const TIMEOUT_MS = 20_000;
const USER_AGENT = "Raycast-SOFA-Extension/1.1";

export const SOFA_WEBSITE = "https://sofa.macadmins.io";

const cache = new Cache();
const CHECKED_KEY = "feed.v2.checkedAt";
const SUMMARY_NAME = "summary";

interface Cached<T> {
  fetchedAt: number;
  /** ContentHash from index.json at the time of the download */
  hash?: string;
  etag?: string;
  feed: T;
}

export interface FeedError {
  platform: PlatformId;
  message: string;
}

export interface LoadResult {
  feeds: RawFeeds;
  /** The small summary file; only used for the betas. Missing when it could not be loaded. */
  summary?: RawSummary;
  /** Feeds that could not be downloaded; an older copy may still be in `feeds`. */
  errors: FeedError[];
  /** When SOFA was last asked for changes */
  fetchedAt?: number;
  /** False when nothing was downloaded, so nothing needs to be rebuilt */
  changed: boolean;
}

function cacheKey(name: string): string {
  return `feed.v2.${name}`;
}

function readCached<T>(name: string): Cached<T> | undefined {
  const text = cache.get(cacheKey(name));
  if (!text) return undefined;
  try {
    const cached = JSON.parse(text) as Cached<T>;
    return typeof cached.fetchedAt === "number" && cached.feed ? cached : undefined;
  } catch {
    return undefined;
  }
}

function readCheckedAt(): number | undefined {
  const value = Number(cache.get(CHECKED_KEY));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function feedName(platform: Platform): string {
  return platform.feed.replace(/\.json$/, "");
}

/** The response, or undefined for 304 Not Modified. */
async function request(file: string, etag?: string): Promise<Response | undefined> {
  const response = await fetch(`${BASE_URL}/${file}`, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      ...(etag ? { "If-None-Match": etag } : {}),
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 304) return undefined;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

/** Feed name → content hash, from index.json. */
async function fetchIndex(): Promise<Map<string, string>> {
  const response = await request("index.json");
  const index = (await response?.json()) as { Feeds?: { Name?: string; ContentHash?: string }[] } | undefined;
  if (!Array.isArray(index?.Feeds)) throw new Error("The index has an unexpected format");
  const hashes = new Map<string, string>();
  for (const feed of index.Feeds) {
    if (feed.Name && feed.ContentHash) hashes.set(feed.Name, feed.ContentHash);
  }
  return hashes;
}

/**
 * Brings one cached file up to date. Returns the entry to use and whether its content is new.
 * `hash` is the file's current hash from the index, when the index could be loaded.
 */
async function refresh<T>(
  name: string,
  file: string,
  options: { hash?: string; hasIndex: boolean; force: boolean; validate: (feed: T) => boolean },
): Promise<{ entry: Cached<T>; changed: boolean } | undefined> {
  const cached = readCached<T>(name);
  const now = Date.now();
  if (cached && !options.force) {
    const isCurrent = options.hasIndex
      ? options.hash !== undefined && cached.hash === options.hash
      : now - cached.fetchedAt < MAX_AGE_MS;
    if (isCurrent) return { entry: cached, changed: false };
  }

  const response = await request(file, cached?.etag);
  if (!response) {
    // 304: the cached copy is the current one.
    if (!cached) throw new Error("HTTP 304 without a cached copy");
    const entry = { ...cached, fetchedAt: now, hash: options.hash ?? cached.hash };
    cache.set(cacheKey(name), JSON.stringify(entry));
    return { entry, changed: false };
  }
  const feed = (await response.json()) as T;
  if (!feed || !options.validate(feed)) throw new Error("The feed has an unexpected format");
  const entry: Cached<T> = {
    fetchedAt: now,
    hash: options.hash,
    etag: response.headers.get("etag") ?? undefined,
    feed,
  };
  cache.set(cacheKey(name), JSON.stringify(entry));
  return { entry, changed: true };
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
  for (const platform of PLATFORMS) {
    const cached = readCached<RawFeed>(platform.id);
    if (cached) feeds[platform.id] = cached.feed;
  }
  return {
    feeds,
    summary: readCached<RawSummary>(SUMMARY_NAME)?.feed,
    errors: [],
    fetchedAt: readCheckedAt(),
    changed: false,
  };
}

/**
 * The feeds, from the cache while it was checked within the last hour, otherwise brought up to date.
 * `force` asks SOFA now and downloads every feed again (still with ETags, so unchanged feeds stay cheap).
 */
export async function loadFeeds(options: { force?: boolean } = {}): Promise<LoadResult> {
  const force = options.force === true;
  const cached = readCachedFeeds();
  const isComplete = PLATFORMS.every((platform) => cached.feeds[platform.id]);
  if (!force && isComplete && cached.fetchedAt && Date.now() - cached.fetchedAt < CHECK_INTERVAL_MS) return cached;

  // Without the index the feeds are still usable; they are then refreshed by age.
  let hashes: Map<string, string> | undefined;
  try {
    hashes = await fetchIndex();
  } catch {
    hashes = undefined;
  }

  const result: LoadResult = { feeds: {}, errors: [], changed: false };
  const validFeed = (feed: RawFeed) => Array.isArray(feed.OSVersions ?? feed.AppVersions);

  await Promise.all([
    ...PLATFORMS.map(async (platform) => {
      try {
        const refreshed = await refresh<RawFeed>(platform.id, platform.feed, {
          hash: hashes?.get(feedName(platform)),
          hasIndex: hashes !== undefined,
          force,
          validate: validFeed,
        });
        if (refreshed) {
          result.feeds[platform.id] = refreshed.entry.feed;
          result.changed ||= refreshed.changed;
        }
      } catch (error) {
        result.errors.push({ platform: platform.id, message: errorMessage(error) });
        if (cached.feeds[platform.id]) result.feeds[platform.id] = cached.feeds[platform.id];
      }
    }),
    (async () => {
      try {
        const refreshed = await refresh<RawSummary>(SUMMARY_NAME, "summary.json", {
          hash: hashes?.get(SUMMARY_NAME),
          hasIndex: hashes !== undefined,
          force,
          validate: (summary) => typeof summary === "object",
        });
        result.summary = refreshed?.entry.feed;
        result.changed ||= refreshed?.changed === true;
      } catch {
        // The betas are an extra; the commands work without them.
        result.summary = cached.summary;
      }
    })(),
  ]);

  // Promise.all finishes in network order; report the errors in platform order.
  const order = PLATFORMS.map((platform) => platform.id);
  result.errors.sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform));

  // After a failure the next run tries again instead of waiting an hour.
  if (result.errors.length === 0) {
    result.fetchedAt = Date.now();
    cache.set(CHECKED_KEY, String(result.fetchedAt));
  } else {
    result.fetchedAt = cached.fetchedAt;
  }
  return result;
}
