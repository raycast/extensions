import { PICK_FILE_FILTER, galleryPositions, isLoginRequiredError } from "./gallerydl.js";
import { GALLERY_PICK_LIMIT_UNLIMITED } from "./limit-constants.js";
import { MAX_TIMER_MS, errorSummary } from "./run.js";
import { SITE_BLOCK_MESSAGE, isSiteBlock } from "./site-block.js";

// Pick Items: a gallery's files, listed once with `gallery-dl -j --range 1-<limit>`, picked in a grid and downloaded
// by their positions (`--range 2,5,7-9`). Everything here is plain data and text, without Raycast, so it is tested on
// its own; the view (src/views/gallery-picker.tsx) only shows it.

export type GalleryItemKind = "image" | "video" | "other";
export type GalleryMedia = "all" | "image" | "video";

export type GalleryItem = {
  /**
   * 1-based position among all the file records the listing printed, in order: the number gallery-dl's `--range`
   * counts. A record whose URL is not a web address (`ytdl:…`, `text:…`) counts as well, as it does for gallery-dl.
   */
  index: number;
  url: string;
  /** `filename.extension` from the record's metadata, else the URL's last part, else `Item <index>`. */
  name: string;
  /** Lower case, without the dot; empty when unknown. */
  extension: string;
  kind: GalleryItemKind;
  /** What the grid shows under the item. */
  title: string;
  subtitle: string;
};

export type GalleryListing = {
  items: GalleryItem[];
  /** Linked galleries (`[6, url, meta]` records): not listed, and left out of a pick. */
  children: number;
  /** gallery-dl's error record, when the listing ended with one. */
  error?: { name?: string; message: string };
  /** The listing reached its limit: the gallery may hold more than it shows. */
  truncated: boolean;
};

type Meta = Record<string, unknown>;

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif", "heic", "heif", "bmp", "tif", "tiff"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "m4v", "mkv", "avi", "flv", "3gp", "m3u8", "mpd"]);
/** Raster pictures Raycast shows as a grid item's content; others get an icon. */
const PREVIEW_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif", "heic", "bmp", "tiff"]);
const MAX_NAME = 120;

const str = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : typeof value === "number" ? String(value) : undefined;

/** A limit the listing can use: a positive whole number, else the most it ever lists. */
export function listingLimit(limit: number): number {
  return Number.isSafeInteger(limit) && limit > 0 ? limit : GALLERY_PICK_LIMIT_UNLIMITED;
}

/**
 * gallery-dl arguments that list a gallery's first `limit` files as JSON, downloading nothing. The same polite pause
 * between requests a download has, and the same browser login. No `-J`: a linked gallery is printed as a link, not
 * followed, so the positions are the link's own files, as a pick's download counts them. The pick's download sets
 * the same pass-all file filter (`PICK_FILE_FILTER`, which says why), so both runs count the files the same way. `--`
 * keeps the URL from being read as an option.
 */
export function buildGalleryListArgs(
  url: string,
  o: { limit: number; sleepRequest?: number; cookiesFromBrowser?: string },
): string[] {
  return [
    "-j",
    "--range",
    `1-${listingLimit(o.limit)}`,
    ...PICK_FILE_FILTER,
    ...(o.sleepRequest && o.sleepRequest > 0 ? ["--sleep-request", String(o.sleepRequest)] : []),
    ...(o.cookiesFromBrowser ? ["--cookies-from-browser", o.cookiesFromBrowser] : []),
    "--",
    url,
  ];
}

/**
 * Without `--sleep-request` an extractor keeps its own pause between requests; the longest in gallery-dl 1.32 is
 * 6 to 12 seconds. With it, no extractor waits less than 1 second (`request_interval_min`).
 */
const LISTING_DEFAULT_PAUSE_S = 12;
const LISTING_MIN_PAUSE_S = 1;
/** What the listing allows the site per item to answer one request, on top of the pause. */
const LISTING_RESPONSE_MS = 3_000;

/**
 * The silence the listing may keep before it is ended. `gallery-dl -j` prints its list only once it has finished, and
 * at normal verbosity nothing on stderr while it works, so the usual idle window would end a listing that makes one
 * request per item (with the pause between them) while it is still working. This one allows, on top of `idleMs`, one
 * request and one pause per item it may list: a listing that is working ends well before, and one that is stuck
 * still ends (gallery-dl also gives up on an unanswered request by itself, after its own timeout and retries).
 */
export function listingIdleMs(idleMs: number, limit: number, sleepRequest?: number): number {
  const pause =
    sleepRequest && Number.isFinite(sleepRequest) && sleepRequest > 0
      ? Math.max(sleepRequest, LISTING_MIN_PAUSE_S)
      : LISTING_DEFAULT_PAUSE_S;
  return Math.min(idleMs + listingLimit(limit) * (pause * 1000 + LISTING_RESPONSE_MS), MAX_TIMER_MS);
}

function isWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** The last part of a web address's path, decoded where it can be. */
function lastPart(url: string): string | undefined {
  if (!isWebUrl(url)) return undefined;
  try {
    const part = new URL(url).pathname.split("/").filter(Boolean).pop();
    if (!part) return undefined;
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  } catch {
    return undefined;
  }
}

function extensionOf(meta: Meta, url: string): string {
  const own = str(meta.extension);
  if (own) return own.toLowerCase().replace(/^\./, "");
  const fromUrl = /\.([a-z0-9]{1,5})$/i.exec(lastPart(url) ?? "")?.[1];
  return fromUrl ? fromUrl.toLowerCase() : "";
}

function kindOf(url: string, extension: string): GalleryItemKind {
  // gallery-dl hands a `ytdl:` file to yt-dlp: a video, whatever its name says.
  if (/^ytdl:/i.test(url) || VIDEO_EXTENSIONS.has(extension)) return "video";
  if (IMAGE_EXTENSIONS.has(extension)) return "image";
  return "other";
}

/** One line of plain text: no control characters or runs of spaces. */
function flat(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** `flat`, and not longer than the grid can use. */
function clean(text: string): string {
  const line = flat(text);
  return line.length > MAX_NAME ? `${line.slice(0, MAX_NAME - 1)}…` : line;
}

function nameOf(meta: Meta, url: string, extension: string, index: number): string {
  const filename = flat(str(meta.filename) ?? "");
  if (filename) return clean(extension ? `${filename}.${extension}` : filename);
  const part = lastPart(url);
  return part ? clean(part) : `Item ${index}`;
}

const KIND_LABEL: Record<GalleryItemKind, string> = { image: "Picture", video: "Video", other: "File" };

/**
 * gallery-dl's `-j` output as the items to pick. Every `[3, url, meta]` record is one position, in the order printed
 * (one whose URL is missing still takes its place, as gallery-dl counted it); `[6, …]` records are linked galleries,
 * counted only; the first `[-1, {error, message}]` record is the error. Never more than `limit` items.
 */
export function parseGalleryListing(json: unknown, limit: number): GalleryListing {
  const most = listingLimit(limit);
  const records = Array.isArray(json) ? (json as unknown[]).filter((r): r is unknown[] => Array.isArray(r)) : [];
  const items: GalleryItem[] = [];
  let position = 0;
  let children = 0;
  let error: GalleryListing["error"];
  for (const record of records) {
    if (record[0] === 6) children += 1;
    else if (record[0] === -1 && !error) {
      const meta = (record[1] ?? {}) as Meta;
      error = { name: str(meta.error), message: str(meta.message) ?? "unknown error" };
    } else if (record[0] === 3) {
      position += 1;
      if (position > most) continue;
      const url = record[1];
      if (typeof url !== "string" || !url.trim()) continue;
      const meta = (record[2] && typeof record[2] === "object" ? record[2] : {}) as Meta;
      const extension = extensionOf(meta, url);
      const kind = kindOf(url, extension);
      const name = nameOf(meta, url, extension, position);
      items.push({
        index: position,
        url,
        name,
        extension,
        kind,
        title: `${position}. ${name}`,
        subtitle: extension ? `${KIND_LABEL[kind]} · ${extension.toUpperCase()}` : KIND_LABEL[kind],
      });
    }
  }
  return { items, children, ...(error ? { error } : {}), truncated: position >= most };
}

/**
 * The picture a grid item shows: the file itself, when it is a raster picture and `safe` (the extension's
 * `safeImageUrl`: https, no local or bare-IP host) lets its address through. Otherwise none, and the view shows an
 * icon. Raycast loads it from the site; the extension fetches nothing.
 */
export function previewSource(item: GalleryItem, safe: (url: string) => string | undefined): string | undefined {
  if (item.kind !== "image" || !PREVIEW_EXTENSIONS.has(item.extension)) return undefined;
  return safe(item.url);
}

/** True when Open in Browser may open the item: a web address, not `ytdl:` or `text:`. */
export function canOpenItem(item: GalleryItem): boolean {
  return isWebUrl(item.url);
}

/** The positions a selection downloads (see `galleryPositions`): sorted, each once, numbers from 1 only. */
export function pickPositions(selected: Iterable<unknown>, maxFiles?: number): number[] {
  return galleryPositions([...selected], maxFiles);
}

export type PickNotice = { kind: "login" | "block" | "error" | "empty" | "galleries"; title: string; text: string };

export function gallerySelection(listing: GalleryListing, media: GalleryMedia, loginHint: string) {
  const notice = emptyNotice(listing, loginHint);
  if (notice) return { items: [], notice };
  if (media === "all") return { items: listing.items };
  const items = listing.items.filter((item) => item.kind === media);
  if (items.length) return { items };
  const empty: PickNotice = {
    kind: "empty",
    title: media === "image" ? "No Images Found" : "No Videos Found",
    text: `No matches in ${sectionTitle(listing).toLowerCase()}. Choose All Files to include other file types.`,
  };
  return { items, notice: stoppedEarly(listing, loginHint) ?? empty };
}

/**
 * What a listing that failed says. A block is the site's limit, not a login matter: its words never point at
 * cookies or signing in, and there is nothing to retry now. A login wall gets the Cookies from Browser hint the
 * download gives (`loginHint`); anything else, gallery-dl's own words, shortened.
 */
export function listingFailure(error: { name?: string; message: string }, loginHint: string): PickNotice {
  const { name, message } = error;
  if (isSiteBlock(message)) return { kind: "block", title: "The Site Is Refusing Requests", text: SITE_BLOCK_MESSAGE };
  if (name === "AuthRequired" || name === "AuthenticationError" || isLoginRequiredError(new Error(message))) {
    return { kind: "login", title: "Login Required", text: loginHint };
  }
  return { kind: "error", title: "Couldn't List the Gallery", text: errorSummary(message, 300, { loginHint }) };
}

/** True when the listing ended with a site block: whatever it got before, nothing is offered for download. */
function endedInBlock(listing: GalleryListing): boolean {
  return listing.error !== undefined && isSiteBlock(listing.error.message);
}

/**
 * What the grid says instead of items, or undefined when it has items to show. A listing a site block cut short
 * shows the block and no items, however many it got: a download now would ask a site that has just refused.
 */
export function emptyNotice(listing: GalleryListing, loginHint: string): PickNotice | undefined {
  if (listing.error && endedInBlock(listing)) return listingFailure(listing.error, loginHint);
  if (listing.items.length > 0) return undefined;
  if (listing.error) return listingFailure(listing.error, loginHint);
  if (listing.children > 0) {
    return {
      kind: "galleries",
      title: "Several Galleries at This Link",
      text: "This link contains galleries rather than individual files. Choose All Files and use Download without picking items.",
    };
  }
  return { kind: "empty", title: "Nothing to Pick", text: "gallery-dl found no files at this link." };
}

/**
 * The title of the grid's one section: the number of items, or "First 60 Items" when the listing stopped at its
 * limit and the gallery may hold more.
 */
export function sectionTitle(listing: GalleryListing): string {
  const count = listing.items.length;
  const items = `${count} ${count === 1 ? "Item" : "Items"}`;
  return listing.truncated ? `First ${items}` : items;
}

/**
 * Short, fixed notes for the section's subtitle, which Raycast cuts when it is long: linked galleries a pick leaves
 * out (those words first), and that the list stopped early. Why it stopped is longer and is shown once, as a toast
 * (`stoppedEarly`).
 */
export function listingNotes(listing: GalleryListing): string[] {
  const notes: string[] = [];
  if (listing.children > 0) {
    notes.push(
      listing.children === 1
        ? "A pick leaves out 1 linked gallery"
        : `A pick leaves out ${listing.children} linked galleries`,
    );
  }
  if (listing.items.length > 0 && listing.error && !endedInBlock(listing)) notes.push("The list stopped early");
  return notes;
}

/**
 * Why a listing that shows items stopped before its end, for a toast when it finishes; undefined when it did not
 * stop early, or when a site block stopped it (the grid then shows the block instead of the items).
 */
export function stoppedEarly(listing: GalleryListing, loginHint: string): PickNotice | undefined {
  if (listing.items.length === 0 || !listing.error || endedInBlock(listing)) return undefined;
  const failure = listingFailure(listing.error, loginHint);
  return { ...failure, title: "The List Stopped Early" };
}

/** The download action's title for `count` selected items. */
export function downloadTitle(count: number): string {
  return count > 0 ? `Download ${count} ${count === 1 ? "Item" : "Items"}` : "Download Items";
}

/**
 * Runs `start` once, on the first `attach`, with a signal that ends it once the view is left. A `detach` aborts it a
 * tick later, so React's mount, cleanup and mount again of the same view (Strict Mode) keeps the one run instead of
 * ending it or starting a second; a re-render or a selection never calls `attach` again.
 */
export function onceUntilLeft(
  start: (signal: AbortSignal) => void,
  later: (fn: () => void) => () => void = (fn) => {
    const timer = setTimeout(fn, 0);
    return () => clearTimeout(timer);
  },
): { attach: () => () => void } {
  let controller: AbortController | undefined;
  let cancelAbort: (() => void) | undefined;
  return {
    attach() {
      cancelAbort?.();
      cancelAbort = undefined;
      if (!controller) {
        controller = new AbortController();
        start(controller.signal);
      }
      const mine = controller;
      return () => {
        cancelAbort = later(() => mine.abort());
      };
    },
  };
}
