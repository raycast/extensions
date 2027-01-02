/**
 * Quote-aware zsh array declaration scanning and tokenization
 * (`plugins=(...)`, `path+=(...)`, `fpath=(...)`).
 */

import { FILE_CONSTANTS } from "../../constants";

/**
 * Index just past the `)` matching the `$(` at `start`, or -1 when the
 * substitution never closes in `text`. The substitution gets its own
 * quote context (starting unquoted after `$(`): inner quotes never leak
 * into the caller's quote state, and a `)` inside inner quotes is
 * content, not the close. `$(` nests, both bare and inside inner double
 * quotes.
 */
function scanSubstitution(text: string, start: number): number {
  let depth = 1;
  let quote: '"' | "'" | null = null;
  let atWordStart = true;
  for (let i = start + 2; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quote === "'") {
      if (ch === "'") quote = null;
      atWordStart = false;
      continue;
    }
    if (ch === "\\") {
      i += 1;
      atWordStart = false;
      continue;
    }
    if (ch === "$" && text[i + 1] === "(") {
      depth += 1;
      i += 1;
      atWordStart = true;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      atWordStart = false;
      continue;
    }
    if (ch === "#" && atWordStart) {
      const nl = text.indexOf("\n", i + 1);
      if (nl === -1) return -1;
      i = nl;
      atWordStart = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      atWordStart = false;
      continue;
    }
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) return i + 1;
      atWordStart = false;
      continue;
    }
    atWordStart = /\s/.test(ch);
  }
  return -1;
}

/**
 * Tokenizes zsh array body lines into elements, honoring the pieces of
 * zsh syntax that whitespace-splitting gets wrong: inline comments
 * (`#` at start of word) end the line, quoted elements may contain
 * whitespace, and backslashes escape. Quotes are stripped from the
 * returned elements — except inside `$(…)`, whose text (quotes and all)
 * is the declaration and is kept verbatim.
 */
export function tokenizeArrayBody(bodyLines: string[]): string[] {
  const tokens: string[] = [];
  for (const line of bodyLines) {
    // Single pass tracking quote state: `#` starts a comment only when it
    // is outside quotes AND begins a word — a `#` inside quotes (or inside
    // a word like foo#bar) is content, not a comment.
    let current = "";
    let quote: '"' | "'" | null = null;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!;
      if (quote === "'") {
        // Inside single quotes nothing escapes, not even backslash.
        if (ch === "'") {
          quote = null;
        } else {
          current += ch;
        }
        continue;
      }
      if (ch === "$" && line[i + 1] === "(") {
        // `$(…)` is one word however many spaces the command inside it
        // has, and its text is kept verbatim — inner quotes are part of
        // the declaration, and never leak into the outer quote state.
        // Applies inside double quotes too.
        const end = scanSubstitution(line, i);
        if (end === -1) {
          // Unclosed on this line: everything after is inside it.
          current += line.slice(i);
          break;
        }
        current += line.slice(i, end);
        i = end - 1;
        continue;
      }
      if (quote === '"') {
        if (ch === "\\") {
          const next = line[i + 1];
          // Inside double quotes a backslash escapes only these; before
          // anything else it stays a literal backslash.
          if (next === '"' || next === "\\" || next === "$" || next === "`") {
            current += next;
            i += 1;
          } else {
            current += ch;
          }
        } else if (ch === '"') {
          quote = null;
        } else {
          current += ch;
        }
        continue;
      }
      if (ch === "\\") {
        const next = line[i + 1];
        if (next !== undefined) {
          current += next;
          i += 1;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === "#" && current === "") {
        // Comment runs to end of line
        break;
      }
      if (/\s/.test(ch)) {
        if (current) {
          tokens.push(current);
          current = "";
        }
        continue;
      }
      current += ch;
    }
    if (current) {
      tokens.push(current);
    }
  }
  return tokens;
}

/**
 * Index of the first `)` that actually closes an array — i.e. is not
 * inside quotes, not backslash-escaped, and not the close of a `$(…)`
 * command substitution (`path+=($(brew --prefix)/bin)`) — or -1. Shares
 * its quote and escape semantics with `tokenizeArrayBody`, so
 * termination and tokenization can never disagree about what a quote
 * covers.
 */
function findUnquotedCloseParen(text: string): number {
  let quote: '"' | "'" | null = null;
  let atWordStart = true;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quote === "'") {
      if (ch === "'") quote = null;
      atWordStart = false;
      continue;
    }
    if (ch === "\\") {
      // Skipping the escaped char is right in both remaining states: it
      // only changes scanning when it hides a quote, whitespace, or a `)`.
      // An escaped space (`git\ #theme`) does NOT begin a new word.
      i += 1;
      atWordStart = false;
      continue;
    }
    if (ch === "$" && text[i + 1] === "(") {
      // `$(…)` is skipped as a unit with its own quote context (see
      // scanSubstitution) — inner quotes and parens are its content.
      const end = scanSubstitution(text, i);
      if (end === -1) return -1;
      i = end - 1;
      atWordStart = false;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      atWordStart = false;
      continue;
    }
    if (ch === "#" && atWordStart) {
      // Inline comment inside an array body runs to end of line; a `)` inside
      // `# )` is comment text, never the closing paren of the array.
      const nl = text.indexOf("\n", i + 1);
      if (nl === -1) return -1;
      i = nl;
      atWordStart = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      atWordStart = false;
      continue;
    }
    if (ch === ")") return i;
    atWordStart = /\s/.test(ch);
  }
  return -1;
}

/** A recognized array declaration and the physical lines it spans. */
export interface ArrayScan {
  /** "plugins" | "path" | "fpath" */
  variable: string;
  /** `+=` (append) vs `=` (set) */
  append: boolean;
  /** Raw body text between the parens, one entry per physical line */
  parts: string[];
  /** 0-based index of the line holding the closing paren */
  closeIndex: number;
}

/**
 * Matches an array declaration (`plugins=(git docker)`, `path+=(`, …)
 * opening at `index` — single-line or spanning several lines as is
 * common in Oh My Zsh configs. Close-paren detection is quote-aware, so
 * a `)` inside a quoted element does not terminate the array. Returns
 * null when the line opens no array or the array never closes.
 */
export function matchArrayAt(lines: readonly string[], index: number): ArrayScan | null {
  const raw = lines[index] ?? "";
  const arrayOpen = raw.match(/^(\s*)(plugins|path|fpath)(\+?)=\s*\((.*)$/);
  if (!arrayOpen) return null;

  const firstBody = arrayOpen[4] ?? "";
  const parts: string[] = [];
  let closeIndex = -1;

  const sameLineClose = findUnquotedCloseParen(firstBody);
  if (sameLineClose !== -1) {
    // Single line — only when nothing but whitespace or a comment
    // follows the close.
    const trailing = firstBody.slice(sameLineClose + 1).trim();
    if (trailing === "" || trailing.startsWith("#")) {
      parts.push(firstBody.slice(0, sameLineClose));
      closeIndex = index;
    }
  } else {
    parts.push(firstBody);
    let scan = index + 1;
    while (scan < lines.length) {
      const bodyLine = lines[scan] ?? "";
      const closePos = findUnquotedCloseParen(bodyLine);
      if (closePos !== -1) {
        parts.push(bodyLine.slice(0, closePos));
        closeIndex = scan;
        break;
      }
      parts.push(bodyLine);
      scan += 1;
    }
  }

  if (closeIndex === -1) return null;
  return { variable: arrayOpen[2]!, append: arrayOpen[3] === "+", parts, closeIndex };
}

/**
 * 1-based numbers of the body and closing lines of every multi-line
 * array. Section detection must ignore these lines: a comment inside an
 * array that happens to match a section-header format must not split
 * the array, or per-section counts would disagree with what the
 * registry (and therefore every view) extracts.
 */
export function multilineArrayInteriorLines(content: string): Set<number> {
  const interior = new Set<number>();
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    if (!raw || raw.trim().length === 0) continue;
    if (raw.length > FILE_CONSTANTS.MAX_LINE_LENGTH) continue;
    const scan = matchArrayAt(lines, index);
    if (scan && scan.closeIndex > index) {
      for (let consumed = index + 1; consumed <= scan.closeIndex; consumed += 1) {
        interior.add(consumed + 1);
      }
      index = scan.closeIndex;
    }
  }
  return interior;
}
