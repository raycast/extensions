import { SPOTIFY_REFUSAL, detectSource, isSpotify } from "./detect.js";
import { isYouTubeChannelTabUrl, isYouTubeChannelUrl, isYouTubePlaylistUrl } from "./rate-limit.js";
import { siteOf } from "./site.js";
import { isValidUrl } from "./url.js";

// Download Links: the links in a text, what each one is, and which of the picked ones a batch takes. No tool is asked
// and nothing is fetched: a link is judged by its address alone.

export type BatchLinkType = "video" | "gallery" | "webpage";
export type BatchLink = {
  url: string;
  /** The site, as the queue counts it (one batch job per site at a time). */
  site: string;
  type: BatchLinkType;
  /** Why the batch does not take it; such a link cannot be picked. */
  refusal?: string;
};

export const PLAYLIST_REFUSAL = "A playlist: open it in Download.";
export const CHANNEL_REFUSAL = "A channel: open it in Download.";

/**
 * What starts a link in a text. The address runs to the first space, angle bracket or double or curly quote. A
 * straight apostrophe does not end it: it is part of many real links (`…/wiki/Conan_O'Brien`).
 */
const CANDIDATE_RE = /https?:\/\/[^\s<>"`“”‘’«»„]+/gi;
/**
 * Punctuation that ends a sentence or closes a quote around a link in prose, never the last character of a real link.
 * An apostrophe inside a link stays; one at its end is the closing quote of `'https://…'`.
 */
const TRAILING_RE = /[.,;:!?']$/;
/** Markdown emphasis: dropped from a link's end only when the same characters open it (`_…_`, `**…**`). */
const EMPHASIS_RE = /[*_]+$/;
const CLOSERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

function count(text: string, char: string): number {
  let n = 0;
  for (const c of text) if (c === char) n++;
  return n;
}

/**
 * A candidate without what follows the link in the text: a full stop, a closing quote, a closing bracket it does not
 * open, and the emphasis that opened it (`opener`, the `*` or `_` run right before it: `**https://…**`). A link's own
 * trailing `_` or `*` (`https://e.com/a_`) is kept when nothing opened it so.
 */
function trimLink(candidate: string, opener = ""): string {
  let link = candidate;
  let emphasis = opener;
  for (;;) {
    const last = link.slice(-1);
    if (!last) return link;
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
  for (const match of text.matchAll(CANDIDATE_RE)) {
    // The emphasis right before the link, which closes after it: `_https://…_`, `**https://…**`.
    const opener = EMPHASIS_RE.exec(text.slice(0, match.index))?.[0] ?? "";
    // `[https://a](https://a)`: a Markdown link whose text is the link itself reads as one run of characters.
    for (const [i, piece] of match[0].split("](").entries()) {
      const link = trimLink(piece, i === 0 ? opener : "");
      if (!/^https?:\/\/./i.test(link) || !isValidUrl(link)) continue;
      const key = linkKey(link);
      if (seen.has(key)) continue;
      seen.add(key);
      links.push(link);
    }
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
  return { url, site, type };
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
