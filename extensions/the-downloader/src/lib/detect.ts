import { SourceType } from "../types.js";
import { isDirectFileUrl } from "./direct-file.js";
import { normalizeUrl } from "./url.js";

const GALLERY_DOMAINS = [
  "reddit.com",
  "redd.it",
  "imgur.com",
  "pixiv.net",
  "deviantart.com",
  "flickr.com",
  "danbooru.donmai.us",
  "gelbooru.com",
  "artstation.com",
  "tumblr.com",
  "instagram.com",
];

/**
 * Pinterest serves the same boards from regional domains (pinterest.de,
 * pinterest.co.uk, …), from country subdomains (in.pinterest.com) and from
 * `pin.it` short links. Only these real domains count: gallery-dl reads any
 * `pinterest.<anything>` host as Pinterest and sends its requests to that host,
 * so a name such as `pinterest.local` would reach the local network. The list
 * is yt-dlp's (its Pinterest extractor keeps it up to date) plus pinterest.se.
 */
const PINTEREST_DOMAINS = [
  "at",
  "be",
  "ca",
  "ch",
  "cl",
  "co",
  "co.at",
  "co.in",
  "co.kr",
  "co.nz",
  "co.uk",
  "com",
  "com.au",
  "com.bo",
  "com.ec",
  "com.mx",
  "com.pe",
  "com.py",
  "com.uy",
  "com.vn",
  "de",
  "dk",
  "ec",
  "es",
  "fr",
  "hu",
  "id",
  "ie",
  "in",
  "info",
  "it",
  "jp",
  "kr",
  "mx",
  "nl",
  "nz",
  "pe",
  "ph",
  "pt",
  "ru",
  "se",
  "th",
  "tw",
  "uk",
  "vn",
].map((tld) => `pinterest.${tld}`);

function isPinterest(host: string): boolean {
  return host === "pin.it" || matches(host, PINTEREST_DOMAINS);
}

const VIDEO_DOMAINS = [
  "youtube.com",
  "youtu.be",
  "vimeo.com",
  "twitch.tv",
  "tiktok.com",
  "x.com",
  "twitter.com",
  "dailymotion.com",
  "bilibili.com",
  "facebook.com",
  "soundcloud.com",
  "streamable.com",
  // The short links of Facebook, Dailymotion and Bilibili.
  "fb.watch",
  "dai.ly",
  "b23.tv",
];

/** The URL's host without `www.`, with or without a scheme; "" when it can't be parsed. */
export function hostnameOf(url: string): string {
  try {
    return new URL(normalizeUrl(url)).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function matches(host: string, domains: string[]): boolean {
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

/** True for YouTube links (youtube.com and its subdomains, youtu.be). */
export function isYouTube(url: string): boolean {
  return matches(hostnameOf(url), ["youtube.com", "youtu.be"]);
}

/**
 * True for YouTube links. yt-dlp needs a JavaScript runtime (Deno) to read
 * YouTube's player; other sites download without one.
 */
export function needsJsRuntime(url: string): boolean {
  return isYouTube(url);
}

/** True for Instagram links (instagram.com and its subdomains). */
export function isInstagram(url: string): boolean {
  return matches(hostnameOf(url), ["instagram.com"]);
}

/**
 * A reel or IGTV video, also under the account's name (`/<user>/reel/<id>`):
 * the links yt-dlp's Instagram extractor reads, minus the reels audio page.
 * Instagram's own sections (`/stories/…`, `/explore/…`) are no account.
 */
const INSTAGRAM_VIDEO_PATH =
  /^\/(?:(?!(?:stories|explore|accounts|direct|p)\/)[^/]+\/)?(?:reels?|tv)\/(?!audio(?:\/|$))[^/]+/;

/**
 * True for an Instagram link that is always a video. A post (`/p/`) can be
 * photos, and a profile or story is many items: those stay with gallery-dl.
 */
function isInstagramVideo(url: string): boolean {
  if (!isInstagram(url)) return false;
  try {
    return INSTAGRAM_VIDEO_PATH.test(new URL(normalizeUrl(url)).pathname);
  } catch {
    return false;
  }
}

/** X's own pages, which are no account's name. */
const X_PAGES =
  "home|explore|search|notifications|messages|settings|compose|login|logout|signup|account|i|intent|share|hashtag|tos|privacy|about|download|jobs|oauth";

/** An account, or the part of it gallery-dl reads as a list of posts (or its picture and banner). */
const X_PROFILE_PATH = new RegExp(
  `^/(?:i/user/\\d+|(?!(?:${X_PAGES})(?:/|$))\\w{1,20}(?:/(?:media|timeline|tweets|all|with_replies|highlights|likes|reposts|articles|photo|header_photo))?)/?$`,
  "i",
);

/**
 * True for a whole account on X, not one of its posts. Only gallery-dl reads one, and X shows it only to someone signed
 * in, so it is a gallery that uses the login of Cookies from Browser.
 */
export function isXProfile(url: string): boolean {
  // Not the other subdomains: help.x.com and docs.x.com are ordinary pages.
  if (!/^(?:mobile\.)?(?:x|twitter)\.com$/.test(hostnameOf(url))) return false;
  return X_PROFILE_PATH.test(new URL(normalizeUrl(url)).pathname);
}

/** The pages that are one video with a transcript yt-dlp or `loom.ts` can read, by the paths such a page has. */
const VIDEO_PAGES: { domains: string[]; path: RegExp }[] = [
  { domains: ["ted.com"], path: /^\/talks\/[^/]+/ },
  { domains: ["loom.com"], path: /^\/(?:share|embed)\/[\da-f]{32}(?:\/|$)/i },
];

/**
 * True for a page to read as the video it is: a TED talk or a Loom recording, whose text is little more than the
 * description. `detectSource` still calls it a webpage: Download finds the video by asking, and can save the page too.
 */
export function isVideoPage(url: string): boolean {
  const host = hostnameOf(url);
  if (!host) return false;
  const { pathname } = new URL(normalizeUrl(url));
  return VIDEO_PAGES.some((site) => matches(host, site.domains) && site.path.test(pathname));
}

/**
 * True for a link into Spotify's player (open.spotify.com). The Downloader
 * refuses these: it does not download from Spotify, and it no longer looks a
 * Spotify link's songs up elsewhere. Every command checks this before a link
 * reaches a tool, so the answer is the same everywhere.
 */
export function isSpotify(url: string): boolean {
  return matches(hostnameOf(url), ["open.spotify.com"]);
}

/** What a refused Spotify link says, wherever it was given: a line for a field or a toast title, and the reason. */
export const SPOTIFY_REFUSAL = {
  title: "Spotify links aren't supported",
  reason: "The Downloader doesn't download music from Spotify.",
} as const;

/** The refusal as one sentence pair, for an error message. */
export const SPOTIFY_UNSUPPORTED = `${SPOTIFY_REFUSAL.title}. ${SPOTIFY_REFUSAL.reason}`;

/**
 * Detect which tool a URL routes to: a video/audio source (yt-dlp), an image
 * gallery (gallery-dl), a link straight to a file (the extension's own
 * download, told by the address's extension alone; the site lists come first,
 * so `i.redd.it/x.jpg` stays a gallery link), or — for any other link — a
 * webpage to save with monolith. Video sites are an explicit allowlist; the catch-all is "webpage",
 * so a plain URL is archived rather than handed to yt-dlp's generic extractor.
 * An unparseable URL also falls through to "webpage". A Spotify link is
 * refused before this is asked (see `isSpotify`).
 */
export function detectSource(url: string): SourceType {
  const host = hostnameOf(url);
  if (isInstagramVideo(url)) return "video";
  if (isPinterest(host) || isXProfile(url)) return "gallery";
  if (matches(host, GALLERY_DOMAINS)) return "gallery";
  if (matches(host, VIDEO_DOMAINS)) return "video";
  if (isDirectFileUrl(normalizeUrl(url))) return "file";
  return "webpage";
}

/**
 * The video sites where a post can just as well be photos, with the paths such a post has. A profile, a feed or a link
 * that is always a video isn't one.
 */
const PHOTO_POSTS: { domains: string[]; path: RegExp }[] = [
  // `/<user>/status/<id>`, `/i/status/<id>` or `/i/web/status/<id>`, also with `/photo/1` after it.
  { domains: ["x.com", "twitter.com"], path: /^\/(?:i\/web|[^/]+)\/status\/\d+(?:\/|$)/ },
  // A slideshow's link says `/video/` as often as `/photo/`; `/t/` is a share link.
  { domains: ["vm.tiktok.com", "vt.tiktok.com"], path: /^\/[^/]+/ },
  { domains: ["tiktok.com"], path: /^\/(?:@[^/]*\/(?:photo|video)\/\d+|t\/[^/]+)/ },
  {
    domains: ["facebook.com"],
    path: /^\/(?:permalink\.php|story\.php|photo(?:\.php)?(?:\/|$)|media\/set|share\/(?![vr]\/)|(?:[^/]+\/)+(?:posts|photos|permalink)(?:\/|$))/,
  },
  { domains: ["bilibili.com"], path: /^\/(?:opus|read)\// },
];

/**
 * True for a post on a video site that takes photos too (X, TikTok, Facebook). `detectSource` calls it a video; its
 * address doesn't tell what it holds.
 */
export function isPhotoPost(url: string): boolean {
  const host = hostnameOf(url);
  if (!host) return false;
  const { pathname } = new URL(normalizeUrl(url));
  return PHOTO_POSTS.some((site) => matches(host, site.domains) && site.path.test(pathname));
}

/**
 * True when only gallery-dl can tell whether the link holds images: a post that can be photos (`isPhotoPost`), and any
 * site `detectSource` doesn't know, since gallery-dl reads hundreds more than its list (Bluesky, Weibo, Behance). Ask
 * it with `readPostMedia`, and settle the link's source with `postSource`.
 */
export function mayHoldImages(url: string): boolean {
  if (!hostnameOf(url)) return false;
  const source = detectSource(url);
  return source === "webpage" || (source === "video" && isPhotoPost(url));
}

/**
 * The gallery sites yt-dlp reads videos from, each with the name its own
 * extractors there start with (Pinterest's domains are added below).
 */
const GALLERY_VIDEO_SITES: { domains: string[]; extractor: string }[] = [
  { domains: ["reddit.com", "redd.it"], extractor: "reddit" },
  { domains: ["imgur.com"], extractor: "imgur" },
  { domains: ["tumblr.com"], extractor: "tumblr" },
  { domains: ["flickr.com"], extractor: "flickr" },
  { domains: ["instagram.com"], extractor: "instagram" },
];

function galleryVideoSite(url: string): string | undefined {
  const host = hostnameOf(url);
  if (isPinterest(host)) return "pinterest";
  return GALLERY_VIDEO_SITES.find((site) => matches(host, site.domains))?.extractor;
}

/**
 * The yt-dlp extractors a link on a gallery site may use (`--use-extractors`),
 * or `undefined` for any other link: the site's own, and the generic one,
 * which only follows a share link (`/share/reel/…`, `/s/…`) to the post.
 * yt-dlp has the site's browser login there (see `usesGalleryLogin`), and
 * Reddit, Tumblr and Pinterest hand a post that only links a video elsewhere
 * (a Reddit post of a YouTube video) on to that site's extractor — with the
 * login, and uncounted by that site's limits. Held to these, such a post
 * fails to read and stays an image post; its video has its own link.
 */
export function galleryVideoExtractors(url: string): string | undefined {
  const site = galleryVideoSite(url);
  return site ? `${site}.*,generic` : undefined;
}

/**
 * True when `extractorKey` (yt-dlp's `extractor_key` for what it read) is the
 * own extractor of `url`'s gallery site: the video is that site's, not one
 * the generic extractor found on a page the link led to.
 */
export function isGallerySiteVideo(url: string, extractorKey: string | null | undefined): boolean {
  const site = galleryVideoSite(url);
  return !!site && !!extractorKey && extractorKey.toLowerCase().startsWith(site);
}

/**
 * True for a gallery link that may be a video yt-dlp can download: a Reddit,
 * Imgur, Tumblr, Flickr or Pinterest video, an Instagram video post. The form
 * asks yt-dlp about these; the other gallery sites have no yt-dlp extractor.
 */
export function galleryMayHaveVideo(url: string): boolean {
  if (detectSource(url) !== "gallery") return false;
  return galleryVideoExtractors(url) !== undefined;
}

/**
 * True where the Cookies from Browser preference logs gallery-dl in: the
 * gallery sites, and Instagram, whose reels are videos. yt-dlp gets the same
 * login there, for the video it downloads instead.
 */
export function usesGalleryLogin(url: string): boolean {
  return isInstagram(url) || detectSource(url) === "gallery";
}
