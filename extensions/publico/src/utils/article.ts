import { Color, Icon, Image } from "@raycast/api";
import { formatDate, parseApiDate } from "./formatDate";
import { Article, AuthorLike, TagLike } from "../api/type";

const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};

const ENTITY_PATTERN = /&(?:amp|lt|gt|quot|apos|nbsp|#39);/g;
const NUMERIC_ENTITY_PATTERN = /&#(?:(\d+)|[xX]([0-9a-fA-F]+));/g;
const MAX_CODE_POINT = 0x10ffff;

// Titles arrive with numeric entities such as "&#129323;" (an emoji).
// String.fromCodePoint throws past U+10FFFF, so an out-of-range entity is
// left as written rather than breaking the render.
function decodeNumericEntity(match: string, dec?: string, hex?: string) {
  const code = dec !== undefined ? Number(dec) : parseInt(hex ?? "", 16);
  return Number.isInteger(code) && code >= 0 && code <= MAX_CODE_POINT
    ? String.fromCodePoint(code)
    : match;
}

export function stripHtml(html: string): string {
  return (
    html
      .replace(/<[^>]*>/g, "")
      // Numeric first: decoding "&amp;" first would turn "&amp;#233;" into a
      // real entity and decode it twice.
      .replace(NUMERIC_ENTITY_PATTERN, decodeNumericEntity)
      .replace(ENTITY_PATTERN, (match) => HTML_ENTITIES[match] ?? match)
      .trim()
  );
}

export const FALLBACK_URL = "https://www.publico.pt";
export const DEFAULT_METADATA_PLACEHOLDER = "Not available";
export const UNKNOWN_DATE_PLACEHOLDER = DEFAULT_METADATA_PLACEHOLDER;
export const INVALID_DATE_PREFIX = "0001-01-01";
const TAG_COLORS: Color.ColorLike[] = [
  Color.Red,
  Color.Purple,
  Color.Green,
  Color.Orange,
  Color.Blue,
  Color.Magenta,
  Color.Yellow,
];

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

export function resolvePublishedDate(article: Article): string {
  const timestamp = article.data ?? article.time ?? "";

  if (!timestamp) {
    return UNKNOWN_DATE_PLACEHOLDER;
  }

  if (timestamp.includes(INVALID_DATE_PREFIX)) {
    return UNKNOWN_DATE_PLACEHOLDER;
  }

  return formatDate(timestamp);
}

/**
 * The article's publication instant, or null when the API sent none, sent its
 * "0001-01-01" no-date value, or sent something unparseable.
 */
export function getArticleDate(article: Article): Date | null {
  const timestamp = article.data ?? article.time ?? "";
  if (!timestamp || timestamp.includes(INVALID_DATE_PREFIX)) {
    return null;
  }
  return parseApiDate(timestamp);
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

export function getTagColor(index: number): Color.ColorLike {
  return TAG_COLORS[index % TAG_COLORS.length];
}

export function getArticleIcon(article: Article): Image.ImageLike {
  if (
    article.multimediaPrincipal &&
    typeof article.multimediaPrincipal === "string"
  ) {
    return { source: article.multimediaPrincipal };
  }

  if (
    article.multimediaPrincipal &&
    typeof article.multimediaPrincipal === "object" &&
    "src" in article.multimediaPrincipal &&
    article.multimediaPrincipal.src
  ) {
    return { source: article.multimediaPrincipal.src as string };
  }

  if (
    article.imagem &&
    typeof article.imagem === "object" &&
    article.imagem.src
  ) {
    return { source: article.imagem.src };
  }

  return { source: Icon.Globe, tintColor: "#1E90FF" };
}
