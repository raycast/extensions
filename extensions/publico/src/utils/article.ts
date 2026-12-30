import { Icon, Image } from "@raycast/api";
import { parse } from "node-html-parser";
import { formatDate, parseApiDate } from "./formatDate";
import { Article, AuthorLike, TagLike } from "../api/type";
import { sidePhotoMarkdown, spacerTag } from "./sidePhoto";

const ENTITY_PATTERN = /&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|[a-zA-Z][a-zA-Z0-9]*);/g;
const MAX_CODE_POINT = 0x10ffff;

// Summaries arrive with named entities such as "&eacute;". The parser knows all
// of them and leaves other names as written.
//
// Titles arrive with numeric entities such as "&#129323;" (an emoji).
// String.fromCodePoint throws past U+10FFFF, so an out-of-range entity is
// left as written rather than breaking the render.
function decodeEntity(match: string, dec?: string, hex?: string) {
  if (dec === undefined && hex === undefined) {
    return match === "&nbsp;" ? " " : parse(match).text;
  }
  const code = dec !== undefined ? Number(dec) : parseInt(hex ?? "", 16);
  // NUL and lone surrogates are not characters and would be invisible, so they
  // become the replacement character, as in an HTML parser.
  if (code === 0 || (code >= 0xd800 && code <= 0xdfff)) {
    return "\uFFFD";
  }
  return Number.isInteger(code) && code >= 0 && code <= MAX_CODE_POINT
    ? String.fromCodePoint(code)
    : match;
}

export function stripHtml(html: string): string {
  // One pass for every entity: with two, the text produced by the first could
  // be decoded again by the second.
  return html
    .replace(/<[^>]*>/g, "")
    .replace(ENTITY_PATTERN, decodeEntity)
    .trim();
}

export const FALLBACK_URL = "https://www.publico.pt";
export const DEFAULT_METADATA_PLACEHOLDER = "Not available";
export const UNKNOWN_DATE_PLACEHOLDER = DEFAULT_METADATA_PLACEHOLDER;
export const INVALID_DATE_PREFIX = "0001-01-01";

export function getArticleUrl(article: Article): string {
  if (article.fullUrl) {
    return article.fullUrl;
  }

  if (!article.url) {
    return FALLBACK_URL;
  }

  let fixedUrl = article.url;
  fixedUrl = fixedUrl.replace("https://www.publico.pthttps//", "https://");
  fixedUrl = fixedUrl.replace("https://www.publico.pthttps/", "https://");
  fixedUrl = fixedUrl.replace("https//", "https://");

  if (!fixedUrl.includes("publico.pt") && !fixedUrl.startsWith("http")) {
    const prefix = fixedUrl.startsWith("/") ? "" : "/";
    fixedUrl = `${FALLBACK_URL}${prefix}${fixedUrl}`;
  }

  return fixedUrl;
}

/** The article's raw timestamp, or null when the API left it empty or unset. */
function getTimestamp(article: Article): string | null {
  const timestamp = article.data ?? article.time;
  return timestamp && !timestamp.includes(INVALID_DATE_PREFIX)
    ? timestamp
    : null;
}

export function resolvePublishedDate(article: Article): string {
  const timestamp = getTimestamp(article);
  return timestamp ? formatDate(timestamp) : UNKNOWN_DATE_PLACEHOLDER;
}

/**
 * The article's publication instant, or null when the API sent none, sent its
 * "0001-01-01" no-date value, or sent something unparseable.
 */
export function getArticleDate(article: Article): Date | null {
  const timestamp = getTimestamp(article);
  return timestamp ? parseApiDate(timestamp) : null;
}

export function cleanDescription(description?: string): string {
  if (!description) {
    return "";
  }

  const patterns = [
    /^(há|hÃ¡)\s+\d+\s+(horas?|dias?|semanas?|meses?)(?:\s*\.{3}|\s+\.\.\.|…)\s*/i,
    /^h[aá]\s+\d+\s+(?:horas?|dias?|semanas?|meses?)(?:\s*\.{3}|\s+\.\.\.|…)\s*/i,
  ];

  let cleanedDesc = description;
  for (const pattern of patterns) {
    const match = cleanedDesc.match(pattern);
    if (match) {
      cleanedDesc = cleanedDesc.substring(match[0].length);
      break;
    }
  }

  return cleanedDesc;
}

function extractAuthorName(author: AuthorLike): string | null {
  if (typeof author === "string") {
    return author;
  }

  if (author && typeof author === "object") {
    if (author.nome && typeof author.nome === "string") {
      return author.nome;
    }

    if (author.name && typeof author.name === "string") {
      return author.name;
    }
  }

  return null;
}

export function formatAuthors(autores: Article["autores"]): string {
  if (!autores) {
    return DEFAULT_METADATA_PLACEHOLDER;
  }

  if (Array.isArray(autores)) {
    const authorNames = autores
      .map((author) => extractAuthorName(author))
      .filter((name): name is string => Boolean(name));

    return authorNames.length > 0
      ? authorNames.join(", ")
      : DEFAULT_METADATA_PLACEHOLDER;
  }

  const singleAuthor = extractAuthorName(autores);
  if (singleAuthor) {
    return singleAuthor;
  }

  return DEFAULT_METADATA_PLACEHOLDER;
}

function isTagObject(
  tag: TagLike | undefined,
): tag is Exclude<TagLike, string> {
  return Boolean(tag) && typeof tag === "object";
}

function normalizeTag(tag: TagLike | undefined): string {
  if (typeof tag === "string") {
    return tag;
  }

  if (!isTagObject(tag)) {
    return "";
  }

  const candidate =
    tag.nome || tag.name || tag.value || tag.titulo || tag.title;

  if (candidate) {
    return candidate;
  }

  if (typeof tag.toString === "function") {
    const text = tag.toString();
    if (text !== "[object Object]") {
      return text;
    }
  }

  return "";
}

export function extractTags(tags: Article["tags"]): string[] {
  if (!tags) {
    return [];
  }

  if (Array.isArray(tags)) {
    return tags
      .map((tag) => normalizeTag(tag))
      .filter(
        (tag) =>
          Boolean(tag) &&
          tag !== "undefined" &&
          tag !== "null" &&
          tag !== "[object Object]",
      );
  }

  const normalized = normalizeTag(tags);
  return normalized ? [normalized] : [];
}

/** The article's main photo, or null when Público sent none. */
export function getArticleImageUrl(article: Article): string | null {
  const main = article.multimediaPrincipal;
  if (main && typeof main === "string") {
    return main;
  }
  if (main && typeof main === "object" && main.src) {
    return main.src;
  }
  if (
    article.imagem &&
    typeof article.imagem === "object" &&
    article.imagem.src
  ) {
    return article.imagem.src;
  }
  return null;
}

export function getArticleIcon(article: Article): Image.ImageLike {
  const source = getArticleImageUrl(article);
  return source ? { source } : { source: Icon.Globe, tintColor: "#1E90FF" };
}

const DETAIL_PHOTO = {
  // The usual 3:2 shape, so the summary wraps at the same width next to every
  // photo.
  width: 120,
  // With the gap, this leaves most summaries the five lines that fit above the
  // metadata. A taller photo is also wider, so more of them would be cut off.
  height: 80,
  gap: 12,
};

// Three title lines. Nearly every Público title fits, so the summary stays put.
const DETAIL_TITLE_HEIGHT = 72;

/**
 * The title, in a space that is always three lines tall: the spacer holds the
 * height, and the line break makes what follows start below it.
 */
function headingMarkdown(title: string): string {
  return `## ${spacerTag(1, DETAIL_TITLE_HEIGHT)}${title}<br clear="all" />`;
}

/**
 * The detail pane's text: the title, then the summary with the photo to its
 * right. A markdown table also gives two columns, but always with a grey header
 * row.
 */
export function buildDetailMarkdown(
  article: Article,
  title: string,
  summary: string,
): string {
  const photo = sidePhotoMarkdown(getArticleImageUrl(article), DETAIL_PHOTO);
  return [headingMarkdown(title), photo, `${summary}\n`]
    .filter(Boolean)
    .join("\n\n");
}
