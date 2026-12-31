import { html as spec, parse, type DefaultTreeAdapterMap } from "parse5";
import type { Video } from "../types.js";
import { lastErrorLine } from "./doctor.js";
import { parseVideoInfo } from "./video-info.js";

const MAX_CANDIDATES = 5;
// The most of a page read to look for a player in it. A web page's HTML is
// rarely over 1 MB, even with its data inlined as JSON.
export const MAX_PAGE_BYTES = 5 * 1024 * 1024;
const MUX_ID = "[A-Za-z0-9]{20,}";
const MUX_PATTERNS = [
  new RegExp(`(?:image|stream)\\.mux\\.com/(${MUX_ID})`, "g"),
  new RegExp(`playback-id=["'](${MUX_ID})["']`, "gi"),
  new RegExp(`"playbackId"\\s*:\\s*"(${MUX_ID})"`, "g"),
];
const MEDIA_URL = /https?:\/\/[^\s"'<>\\]+?\.(?:m3u8|mp4|webm|mov)(?:\?[^\s"'<>\\]*)?(?=["'\s<>)\\]|$)/gi;
const MUX_IN_URL = new RegExp(`(?:image|stream)\\.mux\\.com/(${MUX_ID})`);
const MUX_ID_ONLY = new RegExp(`^${MUX_ID}$`);
const PLAYER_ELEMENTS = new Set(["video", "source", "mux-player", "mux-video"]);
const IMAGE_EXT = /\.(?:jpe?g|png|gif|webp|avif|svg)(?:[?#]|$)/i;

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
type Document = DefaultTreeAdapterMap["document"];

export type LoadedVideo = Video & {
  mediaUrl?: string;
  mediaReferer?: string;
};

export function isNoVideoOnPage(stderr: string): boolean {
  const errorLine = lastErrorLine(stderr.split("\n"))?.trim();
  if (!errorLine) return false;
  if (/unsupported url/i.test(errorLine)) return true;
  return /^ERROR:\s*\[(?:generic|html5)\]/i.test(errorLine) && /no video formats found/i.test(errorLine);
}

function fromCodePoint(code: number): string {
  return code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? "�" : String.fromCodePoint(code);
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]{1,8});/gi, (_, hex: string) => fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d{1,10});/g, (_, dec: string) => fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

// HTML attributes escape "&", and JSON in a script escapes "/" and may escape "&".
function unescapePage(html: string): string {
  return decodeEntities(html.replace(/\\\//g, "/").replace(/\\u0026/gi, "&"));
}

function muxStream(id: string): string {
  return `https://stream.mux.com/${id}.m3u8`;
}

function muxStreams(text: string): string[] {
  return MUX_PATTERNS.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => muxStream(match[1])));
}

function rank(url: string): number {
  if (url.startsWith("https://stream.mux.com/")) return 0;
  if (/\.m3u8(?:\?|$)/i.test(url)) return 1;
  return 2;
}

function resolveUrl(href: string, base: string): string | undefined {
  try {
    return new URL(href, base).href;
  } catch {
    return undefined;
  }
}

function attrsOf(element: Element): Map<string, string> {
  return new Map(element.attrs.map((attr) => [attr.name, attr.value]));
}

function streamsOf(element: Element, base: string): string[] {
  const attrs = attrsOf(element);
  const streams: string[] = [];
  const playbackId = attrs.get("playback-id") ?? attrs.get("playbackid");
  if (playbackId && MUX_ID_ONLY.test(playbackId)) streams.push(muxStream(playbackId));
  for (const url of [attrs.get("poster"), attrs.get("src")]) {
    const id = url?.match(MUX_IN_URL)?.[1];
    if (id) streams.push(muxStream(id));
  }
  const src = attrs.get("src");
  if (src && !src.startsWith("blob:") && !src.startsWith("data:") && !IMAGE_EXT.test(src)) {
    const resolved = resolveUrl(src, base);
    if (resolved) streams.push(resolved);
  }
  return streams;
}

// parse5 builds the page as a browser with scripting on would, so tag-shaped
// text in a script, comment, attribute value, <noscript> or <textarea> is not
// an element.
function parsePage(html: string): Document {
  return parse(html, { scriptingEnabled: true, sourceCodeLocationInfo: true });
}

function forEachHtmlElement(
  node: Node,
  callback: (element: Element) => void,
  { templates = true }: { templates?: boolean } = {},
): void {
  if ("tagName" in node) {
    if (node.namespaceURI === spec.NS.HTML) callback(node);
    if (templates && "content" in node) forEachHtmlElement(node.content, callback, { templates });
  }
  if ("childNodes" in node) {
    for (const child of node.childNodes) forEachHtmlElement(child, callback, { templates });
  }
}

function documentBase(document: Document, pageUrl: string): string {
  let href: string | undefined;
  forEachHtmlElement(
    document,
    (element) => {
      if (href === undefined && element.tagName === "base") href = attrsOf(element).get("href");
    },
    { templates: false },
  );
  return (href !== undefined && resolveUrl(href, pageUrl)) || pageUrl;
}

// A <source> also feeds <audio> and <picture>; only a video player's counts.
function isVideoParent(source: Element): boolean {
  const parent = source.parentNode;
  return !!parent && "tagName" in parent && parent.tagName !== "source" && PLAYER_ELEMENTS.has(parent.tagName);
}

function playerStreams(document: Document, pageUrl: string): string[] {
  const base = documentBase(document, pageUrl);
  const players: { offset: number; streams: string[] }[] = [];
  forEachHtmlElement(document, (element) => {
    if (PLAYER_ELEMENTS.has(element.tagName) && (element.tagName !== "source" || isVideoParent(element))) {
      players.push({
        offset: element.sourceCodeLocation?.startOffset ?? Infinity,
        streams: streamsOf(element, base),
      });
    }
  });
  // The tree can move an element away from where it was written, so sort by
  // where each one starts in the page.
  return players.sort((a, b) => a.offset - b.offset).flatMap((player) => player.streams);
}

function streamsIn(document: Document, html: string, pageUrl: string): string[] {
  const text = unescapePage(html);
  const elsewhere = [...muxStreams(text), ...[...text.matchAll(MEDIA_URL)].map((match) => match[0])].sort(
    (a, b) => rank(a) - rank(b),
  );
  return [...new Set([...playerStreams(document, pageUrl), ...elsewhere])];
}

export function findEmbeddedStreams(html: string, pageUrl: string): string[] {
  return streamsIn(parsePage(html), html, pageUrl);
}

function titleOf(document: Document): string | undefined {
  let og: string | undefined;
  let title: string | undefined;
  forEachHtmlElement(document, (element) => {
    if (element.tagName === "meta" && og === undefined) {
      const attrs = attrsOf(element);
      if (attrs.get("property") === "og:title") og = attrs.get("content");
    } else if (element.tagName === "title" && title === undefined) {
      title = element.childNodes.map((child) => ("value" in child ? child.value : "")).join("");
    }
  });
  for (const candidate of [og, title]) {
    const cleaned = candidate?.replace(/\s+/g, " ").trim();
    if (cleaned) return cleaned;
  }
  return undefined;
}

export function findPageTitle(html: string): string | undefined {
  return titleOf(parsePage(html));
}

function stderrOf(error: unknown): string {
  if (error && typeof error === "object" && "stderr" in error && typeof error.stderr === "string") return error.stderr;
  return "";
}

export type VideoInfoSources = {
  dumpJson: (target: string, referer?: string) => Promise<string>;
  // Fetches a page, returning its HTML and the address it ended up at after redirects.
  fetchHtml: (url: string) => Promise<{ html: string; url: string }>;
};

export async function loadVideoInfo(url: string, sources: VideoInfoSources): Promise<LoadedVideo> {
  try {
    return parseVideoInfo(await sources.dumpJson(url));
  } catch (error) {
    if (!isNoVideoOnPage(stderrOf(error))) throw error;

    // yt-dlp accepts an address typed without a scheme; fetch and URL don't.
    const pageUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
    let page: { html: string; url: string };
    try {
      page = await sources.fetchHtml(pageUrl);
    } catch {
      throw error;
    }

    let candidates: string[];
    let pageTitle: string | undefined;
    try {
      const document = parsePage(page.html);
      candidates = streamsIn(document, page.html, page.url).slice(0, MAX_CANDIDATES);
      pageTitle = titleOf(document);
    } catch {
      throw error;
    }

    for (const candidate of candidates) {
      try {
        const video = parseVideoInfo(await sources.dumpJson(candidate, page.url));
        return { ...video, title: pageTitle ?? video.title, mediaUrl: candidate, mediaReferer: page.url };
      } catch {
        continue;
      }
    }
    throw error;
  }
}

// The yt-dlp arguments that name what to download: the stream found in the
// page, with the page as the referer, as a browser playing it would send.
export function downloadTarget(video: LoadedVideo | undefined, pageUrl: string): string[] {
  return video?.mediaUrl ? ["--referer", video.mediaReferer ?? pageUrl, video.mediaUrl] : [pageUrl];
}

// The same for running yt-dlp directly, with "--" so that it can't take the URL
// for an option.
export function downloadTargetArgs(video: LoadedVideo | undefined, pageUrl: string): string[] {
  const target = downloadTarget(video, pageUrl);
  return [...target.slice(0, -1), "--", ...target.slice(-1)];
}

const DUMP_HEADER = /^\[generic\] Dumping request to (.+)$/;
// A repeated group, (?:x{4})*, overflows the regex stack on a body of a few MB,
// so the length is checked separately.
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const MAX_DUMP_LENGTH = Math.ceil(MAX_PAGE_BYTES / 3) * 4;

function isCompleteBase64(body: string): boolean {
  return body.length % 4 === 0 && BASE64.test(body);
}

// Reads the page out of yt-dlp's --dump-pages output: a "Dumping request to
// <final URL>" line, then the body as one base64 line. A site that shows a
// consent gate first makes yt-dlp read the same page again, so a run of dumps
// of the first URL keeps the last; a dump of any other URL (an embed, a
// manifest) ends the run.
export function parseDumpedPage(output: string): { html: string; url: string } | undefined {
  const lines = output.split(/\r?\n/);
  let page: { body: string; url: string } | undefined;
  for (let i = 0; i < lines.length - 1; i++) {
    const url = lines[i].match(DUMP_HEADER)?.[1];
    const body = lines[i + 1];
    if (!url || !body || !isCompleteBase64(body)) continue;
    if (page && url !== page.url) break;
    page = { body, url };
    i++;
  }
  if (!page || page.body.length > MAX_DUMP_LENGTH) return undefined;
  const bytes = Buffer.from(page.body, "base64");
  if (bytes.byteLength > MAX_PAGE_BYTES) return undefined;
  return { html: new TextDecoder("utf-8").decode(bytes), url: page.url };
}

// Some sites send a bare page, or none, to clients that don't look like a browser.
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

// A media file or download is never a page to search. Any other type is read,
// up to the size limit, since a page can be served with the wrong one.
const NOT_A_PAGE = /^(?:video|audio|image|font)\/|^application\/octet-stream\b/i;

async function refuse(response: Response, message: string): Promise<never> {
  await response.body?.cancel().catch(() => undefined);
  throw new Error(message);
}

export async function fetchPageHtml(url: string): Promise<{ html: string; url: string }> {
  const response = await fetch(url, {
    headers: { "User-Agent": BROWSER_USER_AGENT },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return refuse(response, `HTTP ${response.status}`);
  const type = response.headers.get("content-type")?.trim() ?? "";
  if (NOT_A_PAGE.test(type)) return refuse(response, `Not a web page (${type})`);
  // Content-Length counts the bytes as sent, before decompression, so it can
  // only be lower than the page's size.
  if (Number(response.headers.get("content-length")) > MAX_PAGE_BYTES) return refuse(response, "Page too large");

  const finalUrl = response.url || url;
  if (!response.body) return { html: "", url: finalUrl };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_PAGE_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new Error("Page too large");
    }
    chunks.push(value);
  }
  // Decoded as response.text() would, which strips every leading byte-order mark.
  return { html: await new Response(Buffer.concat(chunks)).text(), url: finalUrl };
}
