import { SPOTIFY_REFUSAL, detectSource, isSpotify } from "./detect.js";
import { isYouTubeChannelTabUrl, isYouTubeChannelUrl, isYouTubePlaylistUrl } from "./rate-limit.js";
import { siteOf } from "./site.js";
import { isValidUrl } from "./url.js";
import { expandRange, readRange } from "./url-range.js";

// Download Links: the links in a text, what each one is, and which of the picked ones a batch takes. No tool is asked
// here and nothing is fetched: a link is judged by its address alone (`link-check.ts` asks about the picked ones).

export type BatchLinkType = "video" | "gallery" | "webpage" | "file";
export type BatchLink = {
  url: string;
  /** The site, as the queue counts it (one batch job per site at a time). */
  site: string;
  type: BatchLinkType;
  /** What it turned out to be once the tools were asked (`checkLink`); without it the worker asks at the link's turn. */
  found?: "gallery" | "video";
  /** Why the batch does not take it; such a link cannot be picked. */
  refusal?: string;
};

export const PLAYLIST_REFUSAL = "A playlist: open it in Download.";
export const CHANNEL_REFUSAL = "A channel: open it in Download.";

/**
 * What starts a link in a text. The address runs to the first space, angle bracket, double or curly quote or backtick.
 * A straight apostrophe does not end it: it is part of many real links (`…/wiki/Conan_O'Brien`); where one does end a
 * link is decided by `linkEnd`.
 */
const CANDIDATE_RE = /https?:\/\/[^\s<>"`“”‘’«»„]+/gi;
/**
 * Punctuation that ends a sentence or closes a quote around a link in prose, never the last character of a real link.
 * An apostrophe inside a link stays; one at its end is the closing quote of `'https://…'`.
 */
const TRAILING_RE = /[.,;:!?']$/;
/**
 * A possessive right after a link in prose (`…watch?v=abc's comments`). A path that really ends in `'s` loses it too:
 * that is rarer than a possessive, and the link without it usually still opens the same page.
 */
const POSSESSIVE_RE = /'s$/;
/**
 * Markdown emphasis right before a link (`_…_`, `**…**`), which closes after it. It opens only at the start of the
 * text or after a space or an opening bracket or quote: the `_` of `x_https://e.com/a_` is part of a word, and the
 * link keeps its own trailing `_`.
 */
const EMPHASIS_RE = /(?:^|(?<=[\s([{<'"‘“«]))[*_]+$/;
/**
 * Where a link ends inside its candidate, before trimming: at a Markdown `](` (`[https://a](https://a)` reads as one run
 * of characters), at a comma directly followed by another link (`https://a,https://b` is a list: a link's own comma is
 * never followed by `http(s)://`), and, for a link opened by a straight apostrophe, at the apostrophe that closes it
 * (`['https://a','https://b']`). An apostrophe followed by a letter or digit is the link's own (`'…/Conan_O'Brien'`).
 */
const ENDS_RE = /\]\(|,(?=https?:\/\/)/i;
const CLOSING_APOSTROPHE_RE = /'(?![\p{L}\p{N}])/u;
const CLOSERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

function count(text: string, char: string): number {
  let n = 0;
  for (const c of text) if (c === char) n++;
  return n;
}

/** How many characters of `candidate` the link may take (see `ENDS_RE`). */
function linkEnd(candidate: string, quoted: boolean): number {
  let end = candidate.search(ENDS_RE);
  if (end < 0) end = candidate.length;
  if (quoted) {
    const quote = candidate.slice(0, end).search(CLOSING_APOSTROPHE_RE);
    if (quote >= 0) end = quote;
  }
  return end;
}

/**
 * A candidate without what follows the link in the text: a full stop, a closing quote, a possessive `'s`, a closing
 * bracket it does not open, and the emphasis that opened it (`opener`, the `*` or `_` run right before it:
 * `**https://…**`). A link's own trailing `_` or `*` (`https://e.com/a_`) is kept when nothing opened it so.
 */
function trimLink(candidate: string, opener = ""): string {
  let link = candidate;
  let emphasis = opener;
  for (;;) {
    const last = link.slice(-1);
    if (!last) return link;
    if (POSSESSIVE_RE.test(link)) {
      link = link.slice(0, -2);
      continue;
    }
    if (TRAILING_RE.test(last)) {
      link = link.slice(0, -1);
      continue;
    }
    // Emphasis closes in the reverse order it opened: `_*https://…*_`.
    if (emphasis && last === emphasis[0]) {
      link = link.slice(0, -1);
      emphasis = emphasis.slice(1);
      continue;
    }
    // `(see https://e.com/a)` loses its `)`; `https://en.wikipedia.org/wiki/Foo_(bar)` keeps it.
    const opener = CLOSERS[last];
    if (opener && count(link, last) > count(link, opener)) {
      link = link.slice(0, -1);
      continue;
    }
    return link;
  }
}

/**
 * The key two spellings of one link share: the parsed address (its scheme and host lowercased, `/` for an empty
 * path) without the `#…` part, which names a place on the same page or video. A path's own trailing slash is kept: a
 * site may serve another page without it.
 */
export function linkKey(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.href;
  } catch {
    return url;
  }
}

/**
 * Every whole http(s) link in `text`, in order and each once (see `linkKey`): in prose, in Markdown (`[t](https://…)`,
 * `<https://…>`) or one per line, without the punctuation around it. Only links `isValidUrl` takes.
 */
export function extractLinks(text: string): string[] {
  const links: string[] = [];
  const seen = new Set<string>();
  const re = new RegExp(CANDIDATE_RE.source, CANDIDATE_RE.flags);
  for (let match = re.exec(text); match; match = re.exec(text)) {
    const before = text.slice(0, match.index);
    // The emphasis right before the link, which closes after it: `_https://…_`, `**https://…**`.
    const opener = EMPHASIS_RE.exec(before)?.[0] ?? "";
    // A straight apostrophe right before the link (or its emphasis) opens a quote the link ends at.
    const quoted = before.slice(0, before.length - opener.length).endsWith("'");
    const end = linkEnd(match[0], quoted);
    // What follows the link in its candidate (the next link of a list, a Markdown link's target) is searched again.
    re.lastIndex = match.index + Math.max(end, 1);
    const link = trimLink(match[0].slice(0, end), opener);
    if (!/^https?:\/\/./i.test(link) || !isValidUrl(link)) continue;
    const key = linkKey(link);
    if (seen.has(key)) continue;
    seen.add(key);
    links.push(link);
  }
  return links;
}

/** What the link is and whether a batch takes it. */
export function classify(url: string): BatchLink {
  const site = siteOf(url);
  const type = detectSource(url);
  if (isSpotify(url)) return { url, site, type, refusal: SPOTIFY_REFUSAL.title };
  // A list or a whole channel is many downloads: the Download form lists them and picks.
  if (isYouTubePlaylistUrl(url)) return { url, site, type, refusal: PLAYLIST_REFUSAL };
  if (isYouTubeChannelUrl(url) || isYouTubeChannelTabUrl(url)) return { url, site, type, refusal: CHANNEL_REFUSAL };
  // A link to files with a second numbered range is not expanded, nor downloaded with its brackets.
  const range = readRange(url);
  if (range.kind === "refused") return { url, site, type, refusal: range.reason };
  return { url, site, type };
}

/** The numbered ranges of one text that stand for more files than are listed: how many they name, and list. */
export type CutRange = { key: string; ranges: number; total: number; listed: number };

/**
 * `links` (one text's) with each numbered range in a link to files (`file[001-025].zip`) expanded into its files, in
 * order. `limit` (the batch cap, or `RANGE_LIMIT_UNLIMITED` without one) holds for all the text's ranges together:
 * each takes what the ones before it left. `cut` says how many files the ranges name and how many are listed, when
 * that is fewer. A range is counted, never listed in full.
 */
export function expandLinks(links: string[], limit: number): { links: string[]; cut?: CutRange } {
  const out: string[] = [];
  let left = Math.max(0, limit);
  let ranges = 0;
  let total = 0;
  let listed = 0;
  const urls: string[] = [];
  for (const url of links) {
    if (readRange(url).kind !== "range") {
      // No range (as it is), or a refused one, listed with its reason.
      out.push(url);
      continue;
    }
    const expanded = expandRange(url, left);
    out.push(...expanded.links);
    left -= expanded.links.length;
    ranges++;
    total += expanded.total;
    listed += expanded.links.length;
    urls.push(url);
  }
  const cut = total > listed ? { key: urls.join(" "), ranges, total, listed } : undefined;
  return { links: out, cut };
}

/** What Download Links says once of ranges longer than it lists; never a way past the limit. */
export function cutRangeText(cut: CutRange, cap: number | undefined): { title: string; message: string } {
  const count = cut.total.toLocaleString("en-US");
  return {
    title: cut.ranges === 1 ? `A numbered range of ${count} files` : `${cut.ranges} numbered ranges of ${count} files`,
    message: `The first ${cut.listed} are listed.${cap !== undefined ? ` ${batchCapText(cap)}` : ""}`,
  };
}

/**
 * Which of the picked links a batch takes: the first `cap` it can take, in order (all of them without a cap). `over`
 * are the ones past the cap, `refused` the ones it never takes.
 */
export function planBatch<T extends { refusal?: string }>(
  links: T[],
  cap: number | undefined,
): { taken: T[]; over: T[]; refused: T[] } {
  const refused = links.filter((link) => link.refusal !== undefined);
  const takeable = links.filter((link) => link.refusal === undefined);
  const most = cap === undefined ? takeable.length : Math.max(0, cap);
  return { taken: takeable.slice(0, most), over: takeable.slice(most), refused };
}

/** What a pick past the cap is told. */
export function batchCapText(cap: number): string {
  return `Up to ${cap} links at once (Limits: Links per Batch).`;
}
