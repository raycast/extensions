import fs from "node:fs";
import { detectSource, isPhotoPost, mayHoldImages } from "./detect.js";
import { parseGalleryListing } from "./gallery-pick.js";
import { AbortError, OnSpawn, runWithWatchdog } from "./run.js";
import { siteOf } from "./site.js";

// What a link holds, asked of gallery-dl without downloading anything: the address alone doesn't tell whether a post is
// a video or photos, nor which of the sites the extension has no list of gallery-dl can read. Free of Raycast, so the
// worker can ask as well (a link of Download Links is asked about when its turn comes).

/** What gallery-dl lists at a link. All counts are of the first files only (see `listedFiles`). */
export type PostMedia = {
  photos: number;
  videos: number;
  /** The listing reached its limit: the link may hold more. */
  more: boolean;
  /** An article or a wiki page: its pictures illustrate a text, which is what the link is for. */
  article: boolean;
  /** Links to other galleries (a profile's sections): no files of its own, but Download follows them. */
  galleries: number;
  /** gallery-dl knows the site but couldn't read the link, in its own words. */
  unread?: string;
};

type Meta = Record<string, unknown>;

/** gallery-dl's extractors of articles that don't call themselves one. */
const ARTICLE_SITES = new Set(["telegraph", "naver-blog", "livedoor", "blogspot", "hatenablog", "bbc", "ao3"]);
/** The sites whose "article" is a post like any other. */
const POST_SITES = new Set(["twitter", "bilibili", "weibo"]);

function isArticle(records: unknown[][]): boolean {
  const meta = records.map((r) => (r[0] === 2 ? r[1] : r[0] === 3 ? r[2] : undefined)).find(Boolean) as
    Meta | undefined;
  const category = String(meta?.category ?? "");
  if (POST_SITES.has(category)) return false;
  return meta?.subcategory === "article" || ARTICLE_SITES.has(category);
}

/**
 * gallery-dl's `-j` output as what the link holds. A post with only text holds nothing. X's animated GIFs count as
 * videos (it serves them as mp4), a slideshow's music counts as neither, and a file without an extension is a picture:
 * the image hosts that leave it out name it only once it is downloaded.
 */
export function countPostMedia(json: unknown, limit: number): PostMedia | undefined {
  if (!Array.isArray(json)) return undefined;
  const { items, children, error, truncated } = parseGalleryListing(json, limit);
  const videos = items.filter((item) => item.kind === "video").length;
  const photos = items.filter(
    (item) => item.kind === "image" || (item.kind === "other" && /^(?:svg)?$/.test(item.extension)),
  ).length;
  return {
    photos,
    videos,
    more: truncated,
    article: isArticle(json.filter(Array.isArray)),
    galleries: children,
    ...(error && photos + videos === 0 ? { unread: error.message } : {}),
  };
}

/**
 * gallery-dl's extractors for links that stand for exactly one other: a short link's post, and an X account's timeline.
 */
const SHORT_LINK_EXTRACTORS = new Set(["pinterest/pinit", "reddit/redirect", "tiktok/vmpost", "twitter/user"]);

/**
 * A short link (pin.it, a Reddit or TikTok share link) prints no post, only a queue record naming the link it stands
 * for. That link, when the output holds nothing else, it comes from a short-link extractor, and it passes the checks
 * a pasted link gets: an http(s) link to a gallery site, or to a post that can be photos. A profile also prints
 * only queue records (its boards or sections), but its first board isn't the profile, so it stays "found nothing"; an
 * X account's one record is its timeline, which is the whole of it. A local address or another kind of site is never
 * read. Pick Items follows a short link the same way.
 */
export function queuedPostUrl(json: unknown): string | undefined {
  const records = Array.isArray(json) ? (json as unknown[][]).filter(Array.isArray) : [];
  if (records.length !== 1 || records[0][0] !== 6) return undefined;
  const [, target, meta] = records[0] as [number, unknown, Meta | undefined];
  if (!SHORT_LINK_EXTRACTORS.has(`${meta?.category}/${meta?.subcategory}`)) return undefined;
  if (typeof target !== "string" || !/^https?:\/\//i.test(target)) return undefined;
  try {
    // The parsed form, read the same way by every tool. Only the listed sites pass, so no local address does.
    const url = new URL(target).href;
    return detectSource(url) === "gallery" || isPhotoPost(url) ? url : undefined;
  } catch {
    return undefined;
  }
}

/** How many files are listed: enough to say what the link is. Facebook is asked once for every photo, so fewer there. */
function listedFiles(url: string): number {
  return siteOf(url) === "facebook.com" ? 4 : 20;
}

/** Most of a listing read. Its JSON carries every file's metadata, more than `runWithWatchdog` keeps of a stream. */
const MAX_LISTING_CHARS = 32 * 1024 * 1024;

/** gallery-dl's words for a site that wants a login. */
const WANTS_LOGIN = /\b(?:40[13]|log ?in|auth\w*|cookies?)\b/i;

/** gallery-dl prints nothing until its list is complete, so this is how long a site has to answer. */
const LISTING_MS = 45_000;

/**
 * Ask gallery-dl what the link holds. Undefined when it isn't installed, doesn't know the site or gave no answer; only
 * an abort throws. The link is read without a login first: most posts are public, and pasting a link shouldn't use the
 * account. The login (`cookiesFromBrowser`) is only for what can't be read without one: a post of a known site, or a
 * link of another whose site wants one. The URL must already be validated and normalized.
 */
export async function readPostMedia(
  binaryPath: string,
  url: string,
  options: { signal?: AbortSignal; cookiesFromBrowser?: string; onSpawn?: OnSpawn } = {},
): Promise<PostMedia | undefined> {
  if (!mayHoldImages(url) || !binaryPath || !fs.existsSync(binaryPath)) return undefined;
  const limit = listedFiles(url);
  const list = async (target: string, cookies?: string): Promise<unknown> => {
    const args = ["-j", "--range", `1-${limit}`, ...(cookies ? ["--cookies-from-browser", cookies] : []), "--", target];
    let text = "";
    try {
      await runWithWatchdog(binaryPath, args, {
        idleMs: LISTING_MS,
        onStdoutChunk: (chunk) => {
          if (text.length <= MAX_LISTING_CHARS) text += chunk;
        },
        abortSignal: options.signal,
        onSpawn: options.onSpawn,
      });
      return JSON.parse(text);
    } catch (error) {
      if (error instanceof AbortError) throw error;
      return undefined;
    }
  };
  const read = async (cookies?: string): Promise<PostMedia | undefined> => {
    const json = await list(url, cookies);
    const next = queuedPostUrl(json);
    return countPostMedia(next ? await list(next, cookies) : json, limit);
  };
  const open = await read();
  if (!open?.unread || !options.cookiesFromBrowser) return open;
  if (!isPhotoPost(url) && !WANTS_LOGIN.test(open.unread)) return open;
  const loggedIn = await read(options.cookiesFromBrowser);
  return loggedIn && !loggedIn.unread ? loggedIn : open;
}
