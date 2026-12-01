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
  const quoted = line.match(/[“"]([^"”]{8,})[”"]/);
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
