import { toPageName } from "@/utils/url";
import { logger } from "@chrismessina/raycast-logger";
import { Cache } from "@raycast/api";

const log = logger.child("[Cache]");

/**
 * Pages the reader has already opened, keyed by their raw markdown URL.
 *
 * `LinkContent` caches its own fetch through `useCachedPromise`, but that cache is internal to
 * the hook and unreachable from the list. This shares the rendered text so "Copy as Markdown"
 * can serve a page without refetching it — and can still serve it offline.
 *
 * Entries carry the time they were written because these URLs are stable while the documents
 * behind them are not: without an age, a page read once would be copied unchanged forever.
 * Past `MAX_AGE_MS` an entry is reported stale, which makes it a fallback rather than an answer.
 *
 * Entries hold converted text, so change the namespace when the conversion in `content.ts`
 * changes. Otherwise a page read today keeps copying the old output for a day.
 */
const cache = new Cache({ namespace: "doc-markdown-2" });

/**
 * A day. Every successful fetch rewrites the entry, whether it came from opening the page or from
 * copying a stale one. Anything fetched within a day copies instantly; anything older is fetched
 * again, with the saved copy kept as the offline fallback.
 */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

type CacheEntry = {
  markdown: string;
  /** Epoch milliseconds. */
  fetchedAt: number;
};

type CachedMarkdown = {
  markdown: string;
  stale: boolean;
};

export function readCachedMarkdown(url: string): CachedMarkdown | undefined {
  let raw: string | undefined;

  try {
    raw = cache.get(url);
  } catch {
    return undefined;
  }

  if (raw === undefined) {
    log.log(`No saved copy of ${toPageName(url)}`);
    return undefined;
  }

  try {
    const entry: CacheEntry = JSON.parse(raw);

    // Anything not matching the current shape — including entries written by an older build,
    // which stored a bare string — is treated as a miss rather than trusted or repaired.
    // Number.isFinite, not typeof: JSON.parse turns an overflowing literal into Infinity, which
    // is a number and would make the entry permanently fresh.
    if (typeof entry?.markdown !== "string" || !Number.isFinite(entry?.fetchedAt)) {
      return undefined;
    }

    // A negative age means the clock moved backwards since the write. Call that stale rather
    // than fresh: the copy stays available as a fallback, but it can never suppress a re-fetch.
    const age = Date.now() - entry.fetchedAt;

    const stale = age < 0 || age > MAX_AGE_MS;

    log.log(`${stale ? "Stale" : "Fresh"} copy of ${toPageName(url)}`, { ageMinutes: Math.round(age / 60_000) });
    return { markdown: entry.markdown, stale };
  } catch {
    return undefined;
  }
}

/** Best effort: the cache is an optimization, so a failed write must not take the view down. */
export function writeCachedMarkdown(url: string, markdown: string): void {
  try {
    const entry: CacheEntry = { markdown, fetchedAt: Date.now() };
    cache.set(url, JSON.stringify(entry));
  } catch (error) {
    // Disk full or an unavailable support directory. The next read simply misses and refetches.
    log.warn(`Could not save ${toPageName(url)}`, error);
  }
}
