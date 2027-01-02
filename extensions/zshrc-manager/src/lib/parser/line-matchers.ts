/**
 * Single-line zsh declaration matchers for aliases, scalar PATH/FPATH,
 * and structured keybindings.
 */

import type { KeybindingMatch, PathLikeMatch, Positioned } from "./types";

/**
 * Scalar PATH/FPATH declaration forms. Each variable ("PATH", "FPATH")
 * gets the same family of matchers. Order matters: the first matching
 * form wins for a given line. Array forms (`path=(…)`, `fpath+=(…)`) are
 * handled by the quote-aware array scanner in `extractDetailed`, which
 * runs before this and consumes those lines.
 */
export function matchPathLike(line: string, upper: string): PathLikeMatch[] | null {
  const out = (entry: string, type: PathLikeMatch["type"]): PathLikeMatch[] => [{ entry, type, line: 0 }];

  let m = line.match(
    new RegExp(
      `^(?:\\s*)(?:export|(?:typeset|declare)(?:\\s+-[A-Za-z]+)*)\\s+${upper}\\s*=\\s*["']?(.+?)["']?(?:\\s*)$`,
    ),
  );
  if (m?.[1]) return out(m[1], "export");

  m = line.match(new RegExp(`^(?:\\s*)${upper}\\+=\\s*["']?:?(.+?)["']?(?:\\s*)$`));
  if (m?.[1] && !m[1].startsWith("(")) return out(m[1], "append");

  m = line.match(new RegExp(`^(?:\\s*)${upper}\\s*=\\s*["']?\\$${upper}:(.+?)["']?(?:\\s*)$`));
  if (m?.[1]) return out(m[1], "append");

  m = line.match(new RegExp(`^(?:\\s*)${upper}\\s*=\\s*["']?(.+?):\\$${upper}["']?(?:\\s*)$`));
  if (m?.[1]) return out(m[1], "prepend");

  // Plain assignment replaces the whole variable — a "set", like the
  // array form. (Deliberate unification decision: the count and the
  // view agree by both listing it.)
  m = line.match(new RegExp(`^(?:\\s*)${upper}\\s*=\\s*["']?(.+?)["']?(?:\\s*)$`));
  if (m?.[1] && !m[1].includes(`$${upper}`)) return out(m[1], "set");

  return null;
}

/**
 * Structured keybinding forms, ported from the legacy parser. Order
 * matters: the most specific form wins. Bare mode/flag lines
 * (`bindkey -e`, `bindkey -v`) deliberately do not match — the
 * keybindings view has nothing to show for them, and counts must agree
 * with the view.
 */
export function matchKeybinding(line: string): KeybindingMatch | null {
  let m = line.match(/^(?:\s*)bindkey\s+-M\s+(\S+)\s+-s\s+(['"])([^'"]+)\2\s+(['"])([^'"]+)\4(?:\s*)$/);
  if (m?.[1] && m[3] && m[5]) {
    return { key: m[3], command: m[5].trim(), widget: "string-replacement", keymap: m[1], line: 0 };
  }
  m = line.match(/^(?:\s*)bindkey\s+-M\s+(\S+)\s+(['"])([^'"]+)\2\s+(\S+)(?:\s*)$/);
  if (m?.[1] && m[3] && m[4]) {
    return { key: m[3], command: m[4].trim(), keymap: m[1], line: 0 };
  }
  m = line.match(/^(?:\s*)bindkey\s+-M\s+(\S+)\s+([^'"\s]\S*)\s+(\S+)(?:\s*)$/);
  if (m?.[1] && m[2] && m[3]) {
    return { key: m[2], command: m[3].trim(), keymap: m[1], line: 0 };
  }
  m = line.match(/^(?:\s*)bindkey\s+-s\s+(['"])([^'"]+)\1\s+(['"])([^'"]+)\3(?:\s*)$/);
  if (m?.[2] && m[4]) {
    return { key: m[2], command: m[4].trim(), widget: "string-replacement", line: 0 };
  }
  m = line.match(/^(?:\s*)bindkey\s+(?!-[MsrRLlevaAdpN])(['"])([^'"]+)\1\s+(\S+)(?:\s*)$/);
  if (m?.[2] && m[3]) {
    return { key: m[2], command: m[3].trim(), line: 0 };
  }
  m = line.match(/^(?:\s*)bindkey\s+(?!-[MsrRLlevaAdpN])([^'"\s]\S*)\s+(\S+)(?:\s*)$/);
  if (m?.[1] && m[2]) {
    return { key: m[1], command: m[2].trim(), line: 0 };
  }
  return null;
}

export const withLine = <T extends Positioned>(entries: T[] | null, line: number): T[] =>
  (entries ?? []).map((entry) => ({ ...entry, line }));

/**
 * Scans a balanced `$(...)` substitution starting at the `$` of `$(` inside a
 * double-quoted string, allowing nested single/double quotes and parentheses
 * without terminating the enclosing double-quoted alias value.
 */
function scanDoubleQuotedCommandSub(text: string, start: number): { raw: string; endIndex: number } | null {
  let i = start + 2;
  let depth = 1;
  let quote: '"' | "'" | null = null;
  while (i < text.length && depth > 0) {
    const ch = text[i]!;
    if (quote === "'") {
      if (ch === "'") quote = null;
      i += 1;
      continue;
    }
    if (ch === "\\" && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    i += 1;
  }
  if (depth !== 0 || quote !== null) return null;
  return { raw: text.slice(start, i), endIndex: i };
}

/**
 * Quote-aware alias parser supporting single-quoted aliases (including
 * concatenated shell single-quote escapes `'\''` and `'"'"'`, or mixed
 * `'echo '"$USER"` concatenations) and double-quoted aliases (including nested
 * quotes inside `$(...)` and backtick substitutions), while rejecting unquoted
 * values and trailing shell control operators (`;;`, `#tag;;`, `; fi`).
 */
export function matchAliasDeclaration(raw: string): { name: string; command: string } | null {
  // Reject whitespace immediately after `=` (e.g. `alias x= 'y=echo hi'`,
  // which defines two separate aliases in zsh).
  const m = raw.match(/^(?:\s*)alias[ \t]+([A-Za-z0-9_.:-]+)=([^\s].*?)\s*$/);
  if (!m?.[1] || !m[2]) return null;
  const name = m[1];
  const rhs = m[2];
  if (!rhs.startsWith("'") && !rhs.startsWith('"')) return null;

  let i = 0;
  let out = "";
  while (i < rhs.length) {
    const ch = rhs[i]!;
    if (ch === "'") {
      const close = rhs.indexOf("'", i + 1);
      if (close === -1) return null;
      out += rhs.slice(i + 1, close);
      i = close + 1;
      continue;
    }
    if (ch === '"') {
      i += 1;
      let closed = false;
      while (i < rhs.length) {
        const dch = rhs[i]!;
        if (dch === "\\" && i + 1 < rhs.length) {
          const next = rhs[i + 1]!;
          // POSIX/Zsh double quotes only strip `\` before `"`, `\`, `$`, and `` ` ``;
          // backslashes before other characters (e.g. `\n`, `\t`) remain literal.
          out += next === '"' || next === "\\" || next === "$" || next === "`" ? next : dch + next;
          i += 2;
          continue;
        }
        if (dch === "$" && rhs[i + 1] === "(") {
          const sub = scanDoubleQuotedCommandSub(rhs, i);
          if (!sub) return null;
          out += sub.raw;
          i = sub.endIndex;
          continue;
        }
        if (dch === "`") {
          let j = i + 1;
          let closedTick = false;
          while (j < rhs.length) {
            if (rhs[j] === "\\" && j + 1 < rhs.length) {
              j += 2;
              continue;
            }
            if (rhs[j] === "`") {
              closedTick = true;
              j += 1;
              break;
            }
            j += 1;
          }
          if (!closedTick) return null;
          out += rhs.slice(i, j);
          i = j;
          continue;
        }
        if (dch === '"') {
          closed = true;
          i += 1;
          break;
        }
        out += dch;
        i += 1;
      }
      if (!closed) return null;
      continue;
    }
    if (ch === "\\" && i + 1 < rhs.length) {
      out += rhs[i + 1]!;
      i += 2;
      continue;
    }
    if (ch === " " || ch === "\t") {
      // A comment after a quoted alias value requires separating whitespace
      // (e.g. `alias x="hi" # note`); `alias x="hi"#tag;;` is NOT a comment.
      const rest = rhs.slice(i).trim();
      if (rest === "" || rest.startsWith("#")) break;
      return null;
    }
    return null;
  }

  if (out.length === 0) return null;
  return { name, command: out };
}

export function hasBalancedQuotes(text: string): boolean {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quote === "'") {
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    }
  }
  return quote === null;
}
