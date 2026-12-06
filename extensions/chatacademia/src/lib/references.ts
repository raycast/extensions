import { cleanList } from "./analysis-tools";

// Turns pasted references (one per line, any common style) into the exact
// titles verify_citations expects (1–150 characters each, at most 5).

export const MAX_TITLES = 5;
export const MAX_TITLE_LENGTH = 150;

function stripNumbering(line: string): string {
  return line
    .replace(/^\s*(\[\d+\]|\d+[.)]|[-*•])\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Best-effort title extraction:
// - quoted titles (MLA, IEEE, Chicago): "Title,"
// - APA/Harvard: Authors (2020). Title. Journal...
// - Vancouver: Authors. Title. Journal. 2020;...
// - otherwise the whole line.
export function extractTitle(reference: string): string {
  const line = stripNumbering(reference);
  // A quoted title follows the authors (Doe, J. "Title." / J. Doe, "Title,")
  // or is the whole line, and ends with its own punctuation or the line. A
  // quoted phrase inside a title (The role of "working memory" in learning)
  // is part of the title, so the whole line is kept.
  const quoted = line.match(/(?:^|[.,:]\s+)[“"]([^"”]{8,}?(?:[.,?!]|(?=[”"]\s*[.,]?\s*$)))[”"]/);
  if (quoted) return clean(quoted[1]);
  const apa = line.match(/\(\s*(?:\d{4}[a-z]?|n\.d\.)[^)]*\)\.?\s*(.+?)(?:\.\s+[A-Z][^.]*|[?!]\s|\.$|$)/);
  if (apa?.[1] && apa[1].length >= 8) return clean(apa[1]);
  const harvard = line.match(/\b\d{4}[a-z]?[.,]?\s+['‘]([^'’]{8,})['’]/);
  if (harvard) return clean(harvard[1]);
  const vancouver = line.match(/^[^,.]+\s[A-Z]{1,3}(?:,\s*[^,.]+\s[A-Z]{1,3})*(?:,?\s*et al)?\.\s+(.+?[.?!])(?:\s|$)/);
  if (vancouver?.[1] && vancouver[1].length >= 8) return clean(vancouver[1]);
  return clean(line);
}

function clean(title: string): string {
  return title
    .replace(/^[\s"'“”‘’]+|[\s"'“”‘’,]+$/g, "")
    .replace(/\.$/, "")
    .slice(0, MAX_TITLE_LENGTH)
    .trim();
}

export function parseReferences(text: string): string[] {
  const titles = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map(extractTitle)
    .filter((title) => title.length > 0);
  return Array.from(new Set(titles));
}

// Titles from the verify-citations AI tool. The AI passes titles, not full
// references, so keep them as written (a quoted phrase inside a title is part
// of it): trim, drop empty items, cap the length; none left is an input error.
export function cleanTitles(titles: unknown): string[] {
  return cleanList(Array.isArray(titles) ? titles : [], "Titles", { required: true, max: MAX_TITLES }).map((title) =>
    title.slice(0, MAX_TITLE_LENGTH).trim(),
  );
}
