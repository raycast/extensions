/**
 * Zsh here-document delimiter parsing.
 */

import type { HeredocState } from "./scan-state";

/**
 * Parses one zsh here-document delimiter word starting immediately after `<<`
 * (e.g. `EOF`, `'EOF'`, `''`, `-"EOF"`, `B!`, `E\OF`), stopping at unquoted
 * whitespace or shell metacharacters (`;`, `&`, `|`, `<`, `>`, `(`, `)`).
 * Empty quoted delimiters (`<<''`, `<<""`) are valid in zsh and match an empty line.
 */
export function parseHeredocDelimiter(
  rawLine: string,
  startIndex: number,
): { state: HeredocState; endIndex: number } | null {
  let i = startIndex;
  let stripTabs = false;
  if (rawLine[i] === "-") {
    stripTabs = true;
    i += 1;
  }
  while (i < rawLine.length && (rawLine[i] === " " || rawLine[i] === "\t")) {
    i += 1;
  }
  let delimiter = "";
  let hasToken = false;
  while (i < rawLine.length) {
    const ch = rawLine[i]!;
    if (/\s|[;&|<>()]/.test(ch)) {
      break;
    }
    if (ch === "'") {
      const close = rawLine.indexOf("'", i + 1);
      if (close === -1) return null;
      delimiter += rawLine.slice(i + 1, close);
      hasToken = true;
      i = close + 1;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let closed = false;
      while (j < rawLine.length) {
        const qch = rawLine[j]!;
        if (qch === "\\" && j + 1 < rawLine.length) {
          const next = rawLine[j + 1]!;
          delimiter += next === '"' || next === "\\" ? next : qch + next;
          j += 2;
          continue;
        }
        if (qch === '"') {
          closed = true;
          j += 1;
          break;
        }
        delimiter += qch;
        j += 1;
      }
      if (!closed) return null;
      hasToken = true;
      i = j;
      continue;
    }
    if (ch === "\\" && i + 1 < rawLine.length) {
      delimiter += rawLine[i + 1]!;
      hasToken = true;
      i += 2;
      continue;
    }
    delimiter += ch;
    hasToken = true;
    i += 1;
  }
  if (!hasToken) return null;
  return { state: { delimiter, stripTabs }, endIndex: i };
}
