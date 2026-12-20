import { GalleryListing, buildGalleryListArgs, listingIdleMs, parseGalleryListing } from "./gallery-pick.js";
import { runWithWatchdog } from "./run.js";
import { queuedPostUrl } from "./sources/post.js";

/**
 * Most of gallery-dl's listing read. Its JSON carries every file's metadata (a few kB each on the big sites), more than
 * `runWithWatchdog` keeps of a stream, so the listing keeps its own copy, up to this.
 */
const MAX_LISTING_CHARS = 32 * 1024 * 1024;

export type GalleryListOptions = {
  limit: number;
  sleepRequest?: number;
  cookiesFromBrowser?: string;
  /** The usual idle window; the listing allows more on top of it (`listingIdleMs`). */
  idleMs: number;
  /** Aborting ends the listing (the grid was left). */
  signal?: AbortSignal;
};

/**
 * Ask gallery-dl once for a gallery's first `limit` files (see `buildGalleryListArgs`). A short link (pin.it, a
 * Reddit share link) prints only the link it stands for: that one is read once more, as Chat About Link reads it
 * (`queuedPostUrl`), and `url` is it, the link a pick's download must use (with linked galleries left out, the short
 * link itself would save nothing). Never retried. Rejects with `AbortError` when aborted, or with gallery-dl's own
 * words when it printed no list.
 */
export async function listGallery(
  binaryPath: string,
  url: string,
  options: GalleryListOptions,
): Promise<{ url: string; listing: GalleryListing }> {
  const read = async (target: string): Promise<unknown> => {
    const chunks: string[] = [];
    let size = 0;
    let tooLarge = false;
    const { code, stderr } = await runWithWatchdog(binaryPath, buildGalleryListArgs(target, options), {
      idleMs: listingIdleMs(options.idleMs, options.limit, options.sleepRequest),
      abortSignal: options.signal,
      onStdoutChunk: (chunk) => {
        if (tooLarge) return;
        size += chunk.length;
        if (size > MAX_LISTING_CHARS) tooLarge = true;
        else chunks.push(chunk);
      },
    });
    if (tooLarge) throw new Error("The gallery's list is too large to read.");
    try {
      return JSON.parse(chunks.join(""));
    } catch {
      throw new Error(stderr.trim() || `gallery-dl exited with code ${code}`);
    }
  };
  const json = await read(url);
  const next = queuedPostUrl(json);
  return next
    ? { url: next, listing: parseGalleryListing(await read(next), options.limit) }
    : { url, listing: parseGalleryListing(json, options.limit) };
}
