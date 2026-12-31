import { readFileSync } from "node:fs";

// The views (`*.tsx`) import @raycast/api and JSX, so node cannot load them in a test. These helpers take one
// expression out of a view's real source, as written there, and evaluate it with the names it uses: the test runs the
// view's own words and arithmetic, never a copy of them.

export const viewSource = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");

/**
 * The text of the balanced `{…}` or `(…)` group that starts at the first `open` at or after `from` in `src`, without
 * the outer pair. Strings and template literals are skipped over whole, so a brace inside one does not count.
 */
export function balanced(src: string, from: number, open = "{"): string {
  const close = open === "{" ? "}" : ")";
  const start = src.indexOf(open, from);
  if (start < 0) throw new Error(`no ${open} after ${from}`);
  let depth = 0;
  for (let index = start; index < src.length; index++) {
    const char = src[index];
    if (char === '"' || char === "'" || char === "`") {
      index = endOfString(src, index);
      continue;
    }
    if (char === open) depth += 1;
    if (char === close) {
      depth -= 1;
      if (depth === 0) return src.slice(start + 1, index);
    }
  }
  throw new Error(`unbalanced ${open} from ${start}`);
}

/** The index of the quote that closes the string or template literal opened at `start` (`${…}` parts skipped). */
function endOfString(src: string, start: number): number {
  const quote = src[start];
  for (let index = start + 1; index < src.length; index++) {
    const char = src[index];
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (quote === "`" && char === "$" && src[index + 1] === "{") {
      // Past the `}` that closes `${…}`; the loop's step moves on from it.
      index += 2 + balanced(src, index + 1, "{").length;
      continue;
    }
    if (char === quote) return index;
  }
  throw new Error(`unterminated string at ${start}`);
}

/**
 * The expression after `key` (for example `message:`) at or after `anchor` in `src`, up to the comma or line end
 * that ends it at the top level: the value of one object property or one `const`.
 */
export function valueAfter(src: string, anchor: string, key: string, end: RegExp = /,\s*\n/): string {
  const at = src.indexOf(anchor);
  if (at < 0) throw new Error(`anchor not found: ${anchor}`);
  const keyAt = src.indexOf(key, at);
  if (keyAt < 0) throw new Error(`key not found after anchor: ${key}`);
  const ends = new RegExp(end.source, "y");
  let index = keyAt + key.length;
  let depth = 0;
  for (; index < src.length; index++) {
    const char = src[index];
    if (char === '"' || char === "'" || char === "`") {
      index = endOfString(src, index);
      continue;
    }
    if ("([{".includes(char)) depth += 1;
    if (")]}".includes(char)) depth -= 1;
    ends.lastIndex = index;
    if (depth === 0 && ends.test(src)) break;
  }
  return src.slice(keyAt + key.length, index).trim();
}

/** Evaluates `expression` with `scope`'s names bound; a name the expression uses and the scope lacks throws. */
export function evaluate<T>(expression: string, scope: Record<string, unknown>): T {
  const names = Object.keys(scope);
  return new Function(...names, `"use strict"; return (${expression});`)(...names.map((name) => scope[name])) as T;
}
