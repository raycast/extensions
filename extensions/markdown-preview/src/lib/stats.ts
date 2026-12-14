import { Lexer, Token } from "marked";

export type MarkdownStats = {
  /** Characters of the Markdown source. */
  characters: number;
  /** Words of the rendered text, without Markdown syntax, URLs or HTML tags. */
  words: number;
  /** Lines of the source, not counting a final line break. */
  lines: number;
  headings: number;
  /** Rounded up; 0 for an empty document. */
  readingTimeMinutes: number;
};

const WORDS_PER_MINUTE = 230;
const OPENING_CODE_TAG = /^<(script|style)\b/i;
const CLOSING_CODE_TAG = /<\/(script|style)\s*>/i;

type TokenWithChildren = Token & {
  tokens?: Token[];
  items?: Token[];
  header?: { tokens: Token[] }[];
  rows?: { tokens: Token[] }[][];
};

function collectText(tokens: Token[], acc: { text: string[]; headings: number }) {
  // Text between an inline <script> or <style> tag and its closing tag is code, not words.
  let insideCode = false;
  for (const token of tokens as TokenWithChildren[]) {
    if (token.type === "html") {
      // A block with both tags is skipped whole; only a lone opening tag hides the text after it.
      if (CLOSING_CODE_TAG.test(token.raw)) insideCode = false;
      else if (OPENING_CODE_TAG.test(token.raw)) insideCode = true;
      continue;
    }
    if (insideCode) continue;
    if (token.type === "heading") acc.headings += 1;
    if (token.type === "space" || token.type === "hr" || token.type === "checkbox") continue;

    if (token.tokens?.length) collectText(token.tokens, acc);
    else if (token.items) collectText(token.items, acc);
    else if (token.header && token.rows) {
      for (const cell of token.header) collectText(cell.tokens, acc);
      for (const row of token.rows) for (const cell of row) collectText(cell.tokens, acc);
    } else if ("text" in token && typeof token.text === "string") acc.text.push(token.text);
  }
}

export function markdownStats(markdown: string): MarkdownStats {
  const acc = { text: [] as string[], headings: 0 };
  collectText(new Lexer({ gfm: true }).lex(markdown), acc);

  const words = acc.text
    .join(" ")
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

  const trimmed = markdown.endsWith("\n") ? markdown.slice(0, -1) : markdown;
  const lines = markdown.length === 0 ? 0 : trimmed.split("\n").length;

  return {
    characters: markdown.length,
    words,
    lines,
    headings: acc.headings,
    readingTimeMinutes: words === 0 ? 0 : Math.ceil(words / WORDS_PER_MINUTE),
  };
}

export function formatReadingTime(minutes: number): string {
  if (minutes === 0) return "—";
  return minutes === 1 ? "1 min" : `${minutes} min`;
}
