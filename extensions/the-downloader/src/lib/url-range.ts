import { detectSource } from "./detect.js";

// Numbered ranges in a link to files: `https://example.com/scans/page[001-025].jpg` is 25 links, page001.jpg to
// page025.jpg. Only links to files are expanded (`detectSource` says "file": a known gallery or video site's link is
// not, whatever its extension); brackets in any other link stay as they are.
// Counted, never listed in full: a range of a billion costs nothing until its first few links are asked for.
// Worker-safe and pure.

/** `[a-b]`: digits only, no step, no letters. */
const RANGE_RE = /\[(\d{1,15})-(\d{1,15})\]/g;

export type UrlRange = {
  /** The link before and after the brackets. */
  before: string;
  after: string;
  start: number;
  end: number;
  /** Digits each number is padded to with zeros (1 for none). */
  width: number;
  /** How many links it stands for. */
  count: number;
};

/** What a link holds: no range, one to expand, or one that is refused and why. */
export type RangeRead = { kind: "none" } | { kind: "range"; range: UrlRange } | { kind: "refused"; reason: string };

/** What a link with a second range is told. */
export const SECOND_RANGE_REASON = "Only one numbered range per link.";

/** Where the host ends: brackets before it are an IPv6 address, never a range. */
function afterAuthority(url: string): number {
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.exec(url);
  if (!scheme) return 0;
  const rest = url.slice(scheme[0].length);
  const end = rest.search(/[/?#]/);
  return scheme[0].length + (end < 0 ? rest.length : end);
}

function link(range: Pick<UrlRange, "before" | "after" | "width">, n: number): string {
  return `${range.before}${String(n).padStart(range.width, "0")}${range.after}`;
}

/**
 * The numbered range in `url`, when it is a link to files once expanded (see the top of this file). A second range in
 * the same link is not expanded: the link is refused, with SECOND_RANGE_REASON.
 */
export function readRange(url: string): RangeRead {
  const from = afterAuthority(url);
  const tail = url.slice(from);
  const matches = [...tail.matchAll(RANGE_RE)];
  if (matches.length === 0) return { kind: "none" };
  const [first] = matches;
  const [startText, endText] = [first[1], first[2]];
  const start = Number(startText);
  const end = Number(endText);
  // Padded when either end is written with a leading zero (`[001-025]`, `[10-01]`), to the longer of the two.
  const padded = [startText, endText].some((t) => t.length > 1 && t.startsWith("0"));
  const width = padded ? Math.max(startText.length, endText.length) : 1;
  const at = from + (first.index ?? 0);
  const range: UrlRange = {
    before: url.slice(0, at),
    after: url.slice(at + first[0].length),
    start,
    end,
    width,
    count: Math.abs(end - start) + 1,
  };
  // Judged with every range at its first number: a link to files with brackets, or any other link as it is.
  const sample = url.slice(0, from) + tail.replace(RANGE_RE, (_, a: string) => a);
  const isFile = (address: string) => detectSource(address) === "file";
  if (!isFile(sample) || !isFile(link(range, start))) return { kind: "none" };
  if (matches.length > 1) return { kind: "refused", reason: SECOND_RANGE_REASON };
  return { kind: "range", range };
}

/** The range's first `limit` links, in its order (descending when it counts down). */
export function rangeLinks(range: UrlRange, limit: number): string[] {
  const n = Math.max(0, Math.min(range.count, Math.floor(limit)));
  const step = range.end >= range.start ? 1 : -1;
  return Array.from({ length: n }, (_, i) => link(range, range.start + i * step));
}

/**
 * `url` expanded: the first `limit` of its links and how many it stands for. A link without a range, or one that is
 * not a link to files, is itself (total 1); a refused one is nothing (total 0) with the reason.
 */
export function expandRange(url: string, limit: number): { links: string[]; total: number; refusal?: string } {
  const read = readRange(url);
  if (read.kind === "none") return { links: [url], total: 1 };
  if (read.kind === "refused") return { links: [], total: 0, refusal: read.reason };
  return { links: rangeLinks(read.range, limit), total: read.range.count };
}

/** What a range is called where it is shown: `A numbered range: 25 files`. */
export function rangeText(range: Pick<UrlRange, "count">): string {
  return `A numbered range: ${range.count.toLocaleString("en-US")} ${range.count === 1 ? "file" : "files"}`;
}
