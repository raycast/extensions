import { createHash } from "node:crypto";
import path from "node:path";
import { isYouTube } from "./detect.js";
import type { MediaChoice } from "./jobs/batch-jobs.js";
import { plural } from "./format.js";
import { isYouTubeChannelTabUrl, isYouTubeChannelUrl, isYouTubePlaylistUrl } from "./rate-limit.js";
import { isValidUrl, normalizeUrl } from "./url.js";
import { sanitizeVideoTitle } from "./video-title.js";
import { ytDlpLead } from "./ytdlp.js";

// Followed channels: what one is, what of its list is new, and what became of each download. Everything here only
// works on the values: `follow-store.ts` keeps them on disk, `follow-check.ts` asks the site and queues the downloads.
// A whole channel is the same thing with its whole list wanted: it is queued a few videos at a time, so it survives a
// restart, a cooldown and a full disk, and goes on where it was.

/** One video, track or episode of a list. */
export type FollowItem = {
  id: string;
  url: string;
  title: string;
  /** Its link says nothing of its title (a podcast's audio file), so the file is named after this one. */
  named?: true;
  /** It appeared after the channel was followed; the rest was there before. */
  fresh?: true;
  /** How many downloads of it have failed. */
  tries?: number;
};

/** `new`: only what appears from now on; `all`: that and everything there is; `once`: everything there is, then done. */
export type FollowMode = "new" | "all" | "once";

export type Follow = {
  schema: 1;
  id: string;
  /** The link that was followed. */
  url: string;
  title: string;
  site: string;
  /** The lists that are read: a YouTube channel's tabs, else the link itself. */
  sources: string[];
  folder: string;
  media: MediaChoice;
  mode: FollowMode;
  everyMs: number;
  createdAt: number;
  paused?: true;
  /** When its list was last read, and is to be read next. */
  checkedAt?: number;
  nextCheckAt: number;
  /** Failed checks in a row. */
  errors: number;
  lastError?: { at: number; message: string };
  /** The first reading of the whole list: which source, and the place in it that comes next. Gone once it is done. */
  listing?: { source: number; next: number };
  /** Every item known, wanted or not: none of them is new again. */
  seen: string[];
  /** The ones of `seen` that were to be downloaded: the rest is still to be had (see `changeMode`). */
  wanted?: string[];
  /** Waiting to be queued, in order. */
  pending: FollowItem[];
  /** In the download queue, each with its job. */
  queued: (FollowItem & { runId: string })[];
  /** Failed, and tried again at `at`. */
  retry: (FollowItem & { at: number })[];
  /** Given up on: the latest `KEEP_FAILED`. */
  failed: { item: FollowItem; message: string; at: number }[];
  /** Saved: the latest `KEEP_RECENT`. */
  recent: { title: string; at: number; filePath?: string }[];
  saved: number;
  /** Stopped by hand or given up on. */
  skipped: number;
  /** Why nothing more is queued for now. */
  hold?: "limit" | "cooldown" | "disk";
  /** Everything of a `once` is done. */
  finishedAt?: number;
};

const KEEP_FAILED = 100;
const KEEP_RECENT = 30;

/** The lists of a YouTube channel that can be followed. */
export const CHANNEL_TABS = ["videos", "shorts", "streams"] as const;
export type ChannelTab = (typeof CHANNEL_TABS)[number];

/** What is read for a link: a YouTube channel's chosen tabs, or the link itself. */
export function sourcesOf(url: string, tabs: readonly ChannelTab[] = ["videos"]): string[] {
  if (!isYouTubeChannelUrl(url)) return [url];
  const parsed = new URL(url);
  parsed.search = "";
  parsed.hash = "";
  // `/@name/featured` and `/@name/playlists` are the channel as well.
  const root = parsed.href.replace(/\/(featured|playlists|community|posts|about|home)?\/*$/i, "");
  return CHANNEL_TABS.filter((tab) => tabs.includes(tab)).map((tab) => `${root}/${tab}`);
}

/** A list whose new items come first. Others (a playlist) may get them anywhere, so all of it is read each time. */
function newestFirst(source: string): boolean {
  return !isYouTubePlaylistUrl(source);
}

/**
 * How many of a list's items are read to look for new ones, and at first to know what is there already. Fewer than at
 * first: when some are removed, older ones move up, and those must still be known.
 */
export const PAGE = 1_000;
const NEW_WINDOW = 30;
const UNSURE_WINDOW = 100;
const SEED_WINDOW = 200;

export function checkWindow(source: string): number {
  if (!newestFirst(source)) return PAGE;
  // Elsewhere than on YouTube the order isn't certain, and a page of a list costs one request.
  return isYouTubeChannelTabUrl(source) ? NEW_WINDOW : UNSURE_WINDOW;
}

/** The next part of a list to read at first: all of it when it is wanted or in no certain order, else its newest. */
export function firstRange(
  follow: Pick<Follow, "mode" | "sources" | "listing">,
): { from: number; to: number } | undefined {
  const { listing } = follow;
  if (!listing) return undefined;
  const whole = follow.mode !== "new" || !newestFirst(follow.sources[listing.source]);
  return { from: listing.next, to: listing.next + (whole ? PAGE : SEED_WINDOW) - 1 };
}

/** The most of one list that is read: a broken list that never ends must not go on forever. */
const MAX_LISTED = 30_000;

/** The first reading after a part with `count` items of `range` came in: the next part, the next source, or done. */
export function nextListing(
  follow: Pick<Follow, "mode" | "sources" | "listing">,
  range: { from: number; to: number },
  count: number,
): Follow["listing"] {
  if (!follow.listing) return undefined;
  const { source } = follow.listing;
  const whole = follow.mode !== "new" || !newestFirst(follow.sources[source]);
  const more = whole && count >= range.to - range.from + 1 && range.to < MAX_LISTED;
  if (more) return { source, next: range.to + 1 };
  return source + 1 < follow.sources.length ? { source: source + 1, next: 1 } : undefined;
}

/** Most items read from the top of a list for new ones: a channel that posts a lot, on a computer that was off for weeks. */
const MOST_NEW = 1_000;

/**
 * The next part of a list to read for new items after `range`, which held `count` places and `items`; undefined when
 * that is all. A list that isn't newest first is read to its end. Any other as far as a part whose last item is known:
 * the first one says nothing, a channel can keep an old video at its top.
 */
export function nextNewRange(
  source: string,
  range: { from: number; to: number },
  { count, items }: Pick<Listing, "count" | "items">,
  seen: ReadonlySet<string>,
): { from: number; to: number } | undefined {
  if (count < range.to - range.from + 1) return undefined;
  const whole = !newestFirst(source);
  const last = items.at(-1);
  if (range.to >= (whole ? MAX_LISTED : MOST_NEW) || (!whole && last && seen.has(last.id))) return undefined;
  return { from: range.to + 1, to: range.to + (whole ? PAGE : SEED_WINDOW) };
}

/**
 * What is new among a list's items, and what was there before without being known. `whole`: the items are the whole
 * list, or it has no order; then every unknown one is new. Else one below everything known is older than all of it.
 */
export function splitNew(
  items: FollowItem[],
  seen: ReadonlySet<string>,
  whole: boolean,
): { fresh: FollowItem[]; older: FollowItem[] } {
  const last = items.findLastIndex(({ id }) => seen.has(id));
  if (whole || last < 0) return { fresh: items, older: [] };
  return { fresh: items.slice(0, last), older: items.slice(last + 1) };
}

/** yt-dlp arguments that list places `from` to `to` of a channel, playlist or feed without reading each item. */
export function buildListingArgs(o: {
  url: string;
  from: number;
  to: number;
  forceIpv4?: boolean;
  denoPath?: string;
  cookiesFromBrowser?: string;
}): string[] {
  return [
    // Never the configuration file: an archive or a filter in it would hide items from the list.
    ...ytDlpLead(false),
    "--flat-playlist",
    "--playlist-items",
    `${o.from}:${o.to}`,
    ...(o.forceIpv4 ? ["--force-ipv4"] : []),
    ...(o.denoPath ? ["--js-runtimes", `deno:${o.denoPath}`] : []),
    ...(o.cookiesFromBrowser ? ["--cookies-from-browser", o.cookiesFromBrowser] : []),
    "--no-warnings",
    "--quiet",
    "--dump-single-json",
    "--",
    o.url,
  ];
}

export type Listing = {
  title?: string;
  items: FollowItem[];
  /** How many places were listed, the ones left out of `items` included. */
  count: number;
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

/** The data yt-dlp hides in a link's fragment for itself: a feed's episode id is there. */
const SMUGGLED_RE = /#__youtubedl_smuggle=.*$/;

/** Form-encoded text as it was; as it is when it isn't. */
function unescaped(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

function itemOf(entry: unknown): FollowItem | undefined {
  const e = (entry ?? {}) as Record<string, unknown>;
  const raw = text(e.url) ?? text(e.webpage_url);
  if (!raw || !/^https?:\/\//i.test(raw)) return undefined;
  const url = raw.replace(SMUGGLED_RE, "");
  const known = text(e.ie_key);
  const smuggled = /"force_videoid":\s*"([^"]+)"/.exec(unescaped(SMUGGLED_RE.exec(raw)?.[0] ?? ""))?.[1];
  // A tracker in front of a podcast's file changes with every reading, its episode doesn't.
  const id = known ? `${known.toLowerCase()}:${text(e.id) ?? url}` : (text(e.id) ?? smuggled ?? url);
  const title = text(e.title);
  return { id, url, title: title ?? url, ...(known || !title ? {} : { named: true as const }) };
}

/**
 * Not to be downloaded yet: a stream that runs or hasn't started, and a video for members only, which often opens to
 * all a few days later. Neither is taken for known, so it is new once it can be downloaded.
 */
function notYet(entry: unknown): boolean {
  const e = (entry ?? {}) as Record<string, unknown>;
  return (
    ["is_live", "is_upcoming", "post_live"].includes(String(e.live_status)) ||
    ["subscriber_only", "premium_only", "needs_auth", "private"].includes(String(e.availability))
  );
}

/**
 * Episodes are saved under their titles, and a podcast can have several "Bonus": each but the oldest gets a few
 * characters of its own, else it would be taken for the file that is there. The same ones each time.
 */
function toldApart(items: FollowItem[]): FollowItem[] {
  const taken = new Set<string>();
  return items
    .toReversed()
    .map((item) => {
      const name = sanitizeVideoTitle(item.title).toLowerCase();
      if (!item.named || !taken.has(name)) {
        taken.add(name);
        return item;
      }
      return { ...item, title: `${item.title} (${createHash("sha256").update(item.id).digest("hex").slice(0, 6)})` };
    })
    .toReversed();
}

/** What `buildListingArgs` printed. Throws for a link that holds one video, or lists instead of videos. */
export function parseListing(json: unknown): Listing {
  const list = json as Record<string, unknown> | null;
  if (!list || !Array.isArray(list.entries)) {
    throw new Error("This link is one video, not a channel, playlist or podcast.");
  }
  const nested = list.entries.some((e) => Array.isArray((e as { entries?: unknown } | null)?.entries));
  if (nested) throw new Error("This link holds several lists. Open one of them and follow that.");
  const items = list.entries
    .filter((entry) => !notYet(entry))
    .map(itemOf)
    .filter((item) => item !== undefined);
  // A YouTube channel's tab is titled "Name - Videos"; a playlist has its own title, and its owner as the channel.
  const ofChannel = /^(UC|@)/.test(String(list.id ?? ""));
  const title = (ofChannel ? (text(list.channel) ?? text(list.uploader)) : undefined) ?? text(list.title);
  return { ...(title ? { title } : {}), items: toldApart(items), count: list.entries.length };
}

/** Take in listed items: the unknown ones are known now and, with `want`, wait to be downloaded. How many were new. */
export function takeIn(follow: Follow, items: FollowItem[], o: { want: boolean; fresh: boolean }): number {
  const seen = new Set(follow.seen);
  const found: FollowItem[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    found.push(o.fresh ? { ...item, fresh: true } : item);
  }
  if (found.length === 0) return 0;
  follow.seen = [...seen];
  // What just appeared goes before the rest of a channel that is still being downloaded.
  if (o.want) {
    follow.pending = o.fresh ? [...found, ...follow.pending] : [...follow.pending, ...found];
    follow.wanted = [...(follow.wanted ?? []), ...found.map((item) => item.id)];
  }
  return found.length;
}

/** Waits before a failed download is tried again; after the last one it is given up on. */
const RETRY_MS = [60 * 60_000, 6 * 60 * 60_000, 24 * 60 * 60_000];

/** A refusal that no later try would change. */
const FINAL_RE =
  /private video|video (?:is )?(?:unavailable|not available|private)|(?:been|was) (?:removed|deleted|terminated)|no longer available|account .{0,40}terminated|copyright|members[- ]only|join this channel|available to (?:this channel's )?members|(?:available|blocked) (?:in|from) your (?:country|location)|drm[- ]protected|requires payment|purchase|confirm your age|age[- ]restricted|local or private network/i;

export type ItemEnd =
  | { status: "done"; filePath?: string }
  /** `blocked`: the site refused everybody for now, which says nothing about this item. */
  | { status: "failed"; message: string; blocked?: boolean }
  | { status: "cancelled" }
  /** Nothing is left that would tell. */
  | { status: "gone" };

/** Only what belongs to the item, without its place in one of the lists. */
function plain({ id, url, title, named, fresh, tries }: FollowItem): FollowItem {
  return { id, url, title, ...(named && { named }), ...(fresh && { fresh }), ...(tries && { tries }) };
}

/** One queued download ended (see `ItemEnd`). */
export function settleItem(follow: Follow, runId: string, end: ItemEnd, now: number): void {
  const found = follow.queued.find((q) => q.runId === runId);
  if (!found) return;
  follow.queued = follow.queued.filter((q) => q !== found);
  const item = plain(found);
  if (end.status === "done") {
    follow.saved++;
    follow.recent = [{ title: item.title, at: now, filePath: end.filePath }, ...follow.recent].slice(0, KEEP_RECENT);
    return;
  }
  if (end.status === "cancelled") {
    follow.skipped++;
    return;
  }
  // Queued once more: a file that was saved is found there, and nothing is downloaded twice.
  if (end.status === "gone") {
    follow.pending.unshift(item);
    return;
  }
  if (end.blocked) {
    follow.retry.push({ ...item, at: now + RETRY_MS[0] });
    return;
  }
  const tries = (item.tries ?? 0) + 1;
  const wait = FINAL_RE.test(end.message) ? undefined : RETRY_MS[tries - 1];
  if (wait === undefined) {
    follow.skipped++;
    follow.failed = [{ item, message: end.message, at: now }, ...follow.failed].slice(0, KEEP_FAILED);
  } else {
    follow.retry.push({ ...item, tries, at: now + wait });
  }
}

/** Put what is due for another try in front of what waits. */
export function retryDue(follow: Follow, now: number): void {
  const due = follow.retry.filter((item) => item.at <= now);
  if (due.length === 0) return;
  follow.retry = follow.retry.filter((item) => item.at > now);
  follow.pending = [...due.map(plain), ...follow.pending];
}

/** Try everything that was given up on once more, now. */
export function retryFailed(follow: Follow): void {
  const again = [...follow.failed.map(({ item }) => item), ...follow.retry];
  follow.skipped = Math.max(0, follow.skipped - follow.failed.length);
  follow.failed = [];
  follow.retry = [];
  follow.pending = [...again.map((item) => plain({ ...item, tries: undefined })), ...follow.pending];
  delete follow.finishedAt;
}

/**
 * Want something else of a channel. Everything instead of only what is new: its list is read again and what wasn't
 * downloaded yet is. Only what is new: the older items that still wait are dropped.
 */
export function changeMode(follow: Follow, mode: FollowMode): void {
  if (mode === follow.mode) return;
  if (follow.mode === "new") {
    follow.seen = [...(follow.wanted ?? [])];
    follow.listing = { source: 0, next: 1 };
  } else if (mode === "new") {
    const dropped = new Set([...follow.pending, ...follow.retry].filter((item) => !item.fresh).map((item) => item.id));
    follow.pending = follow.pending.filter((item) => item.fresh);
    follow.retry = follow.retry.filter((item) => item.fresh);
    follow.wanted = follow.wanted?.filter((id) => !dropped.has(id));
  }
  follow.mode = mode;
  follow.nextCheckAt = 0;
  delete follow.finishedAt;
}

/** Read other lists of a channel. One that is added is read for what it holds already, so that isn't taken for new. */
export function changeSources(follow: Follow, sources: string[]): void {
  const kept = follow.sources.filter((source) => sources.includes(source));
  const added = sources.filter((source) => !follow.sources.includes(source));
  if (added.length === 0 && kept.length === follow.sources.length) return;
  const unread = follow.listing ? follow.sources.slice(follow.listing.source) : [];
  follow.sources = [...kept.filter((s) => !unread.includes(s)), ...kept.filter((s) => unread.includes(s)), ...added];
  const first = follow.sources.findIndex((source) => unread.includes(source) || added.includes(source));
  if (first >= 0) follow.listing = { source: first, next: 1 };
  else delete follow.listing;
  follow.nextCheckAt = 0;
  delete follow.finishedAt;
}

/** A check failed: said, and tried again later each time, a day at most. */
export function checkFailed(follow: Follow, message: string, now: number): void {
  follow.errors++;
  follow.lastError = { at: now, message };
  follow.nextCheckAt = now + Math.min(24 * 60 * 60_000, 15 * 60_000 * 2 ** (follow.errors - 1));
}

export function checkDone(follow: Follow, now: number): void {
  follow.errors = 0;
  delete follow.lastError;
  follow.checkedAt = now;
  follow.nextCheckAt = now + follow.everyMs;
}

/** What is still to come of it: waiting, in the queue, or to be tried again. */
export function remaining(follow: Pick<Follow, "pending" | "queued" | "retry">): number {
  return follow.pending.length + follow.queued.length + follow.retry.length;
}

/** Whether a `once` has everything it will get. */
export function isOver(follow: Follow): boolean {
  return follow.mode === "once" && !follow.listing && remaining(follow) === 0;
}

const HOLD: Record<NonNullable<Follow["hold"]>, string> = {
  limit: "waiting for the hourly YouTube limit",
  cooldown: "waiting out the YouTube cooldown",
  disk: "waiting for free disk space",
};

/** Where it stands, in a few words. */
export function followStatus(follow: Follow): string {
  if (follow.paused) return "Paused";
  if (follow.listing) return "Reading the List";
  const left = remaining(follow);
  if (left > 0) {
    if (follow.hold) return `${left} left, ${HOLD[follow.hold]}`;
    return follow.lastError && follow.errors === 0 ? `${left} left, Couldn't Go On` : `${left} left`;
  }
  if (follow.finishedAt) return "Finished";
  return follow.lastError ? "Couldn't Check" : "Up to Date";
}

/** When its list is read next, in a few words; undefined when it isn't. */
export function nextCheckText(follow: Follow, now: number): string | undefined {
  if (follow.paused || follow.finishedAt || follow.mode === "once") return undefined;
  const minutes = Math.round((follow.nextCheckAt - now) / 60_000);
  if (minutes < 1) return "soon";
  return minutes < 90 ? `in ${minutes} min` : `in ${Math.round(minutes / 60)} h`;
}

/** The folder a channel's files go to: its name inside the Download Folder. */
export function followFolder(downloads: string, title: string): string {
  return path.join(downloads, sanitizeVideoTitle(title).trim() || "Channel");
}

/** The words of what arrived since the last look: one title, or how many. */
export function arrivedText(titles: string[]): string {
  return titles.length === 1 ? titles[0] : `${plural(titles.length, "new download")}: ${titles.slice(0, 3).join(", ")}`;
}

/** The link to follow in what was typed or pasted: a YouTube handle by itself will do. Undefined when it is none. */
export function followLink(typed: string): string | undefined {
  const value = typed.trim();
  if (/^@[\w.-]+$/.test(value)) return `https://www.youtube.com/${value}`;
  if (!isValidUrl(value)) return undefined;
  const url = normalizeUrl(value);
  // A video opened from a playlist: the playlist is meant. A mix ("RD…") is made up anew each time and never ends.
  const list = isYouTube(url) ? new URL(url).searchParams.get("list") : null;
  return list && !/^(RD|UL)/.test(list) ? `https://www.youtube.com/playlist?list=${encodeURIComponent(list)}` : url;
}

/** One list by its address, however the link is written. */
function sourceKey(source: string): string {
  const url = new URL(source);
  const pathname = url.pathname.replace(/\/+$/, "");
  const handle = isYouTubeChannelTabUrl(source) && !/^\/channel\//i.test(pathname);
  return `${url.hostname.replace(/^(www|m)\./, "")}${handle ? pathname.toLowerCase() : pathname}${url.search}`;
}

/** Whether a channel that is followed already has one of these lists. */
export function sameFollow(follow: Pick<Follow, "sources">, sources: string[]): boolean {
  const known = new Set(follow.sources.map(sourceKey));
  return sources.some((source) => known.has(sourceKey(source)));
}

/** Where Apple says which feed a show on Apple Podcasts has: its pages list no episodes yt-dlp could read. */
export function feedOfApplePodcast(url: string): string | undefined {
  const parsed = new URL(url);
  if (parsed.hostname !== "podcasts.apple.com" || parsed.searchParams.has("i")) return undefined;
  const id = /\/id(\d+)\/?$/.exec(parsed.pathname)?.[1];
  return id ? `https://itunes.apple.com/lookup?entity=podcast&id=${id}` : undefined;
}

/** Whether a link is a channel or a list by its address, so that following it can be offered. */
export function looksFollowable(url: string): boolean {
  if (isYouTube(url)) return isYouTubeChannelUrl(url) || isYouTubeChannelTabUrl(url) || isYouTubePlaylistUrl(url);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (feedOfApplePodcast(url)) return true;
  const host = parsed.hostname.replace(/^(www|m)\./, "");
  if (host === "tiktok.com") return /^\/@[^/]+\/?$/.test(parsed.pathname);
  if (host === "soundcloud.com")
    return (
      /^\/[^/]+(\/(tracks|sets\/[^/]+))?\/?$/.test(parsed.pathname) &&
      !/^\/(discover|you|search|upload)\/?/.test(parsed.pathname)
    );
  if (host === "twitch.tv") return /^\/[^/]+\/(videos|clips)\/?$/.test(parsed.pathname);
  return /\.(rss|xml)$|\/(feed|rss)\/?$/i.test(parsed.pathname) || /^(feeds?|rss)\./.test(host);
}
