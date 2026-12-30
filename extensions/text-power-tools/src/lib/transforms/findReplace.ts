import { ExecutionResult } from "../types";

export type FindReplaceMode = "literal" | "literalInsensitive" | "regex" | "regexInsensitive" | "regexMultiline";
export type FindReplaceScope = "all" | "firstInText" | "firstPerLine";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function unescapeReplacement(raw: string): string {
  return raw.replace(/\\([nrt\\])/g, (_, ch: string) => {
    switch (ch) {
      case "n":
        return "\n";
      case "r":
        return "\r";
      case "t":
        return "\t";
      case "\\":
        return "\\";
      default:
        return `\\${ch}`;
    }
  });
}

const UNICODE_PERSIAN_WORD_CHAR = "[\\p{L}\\p{N}\\p{M}_\\u200C]";

function buildPattern(
  find: string,
  mode: FindReplaceMode,
  global = true,
  wholeWord = false,
): { regex: RegExp; isLiteral: boolean } {
  const g = global ? "g" : "";
  const u = wholeWord ? "u" : "";
  const wrapWholeWord = (source: string): string =>
    wholeWord ? `(?<!${UNICODE_PERSIAN_WORD_CHAR})(?:${source})(?!${UNICODE_PERSIAN_WORD_CHAR})` : source;

  switch (mode) {
    case "literal":
      return { regex: new RegExp(wrapWholeWord(escapeRegExp(find)), `${g}${u}`), isLiteral: true };
    case "literalInsensitive":
      return { regex: new RegExp(wrapWholeWord(escapeRegExp(find)), `${g}i${u}`), isLiteral: true };
    case "regex":
    case "regexInsensitive":
    case "regexMultiline": {
      const flags = mode === "regexInsensitive" ? `${g}i${u}` : mode === "regexMultiline" ? `${g}m${u}` : `${g}${u}`;
      try {
        return { regex: new RegExp(wrapWholeWord(find), flags), isLiteral: false };
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new Error(`Invalid regex "${find}": ${reason}`);
      }
    }
  }
}

export interface FindReplaceStatsResult extends ExecutionResult {
  matchCount: number;
  changedCount: number;
}

function renderRegexReplacement(
  replacement: string,
  matched: string,
  captures: readonly (string | undefined)[],
  offset: number,
  source: string,
  namedGroups: Record<string, string | undefined> | undefined,
): string {
  return replacement.replace(/\$\$|\$&|\$`|\$'|\$<([^>]+)>|\$(\d{1,2})/g, (token, name?: string, digits?: string) => {
    if (token === "$$") return "$";
    if (token === "$&") return matched;
    if (token === "$`") return source.slice(0, offset);
    if (token === "$'") return source.slice(offset + matched.length);
    if (name !== undefined) {
      return namedGroups?.[name] ?? "";
    }
    if (digits !== undefined) {
      const idx = Number(digits);
      if (idx >= 1 && idx <= captures.length) {
        return captures[idx - 1] ?? "";
      }
      if (digits.length === 2) {
        const single = Number(digits[0]);
        if (single >= 1 && single <= captures.length) {
          return `${captures[single - 1] ?? ""}${digits[1]}`;
        }
      }
      return token;
    }
    return token;
  });
}

function replaceWithStats(
  input: string,
  regex: RegExp,
  replacement: string,
  isLiteral: boolean,
): { output: string; matchCount: number; changedCount: number } {
  let matchCount = 0;
  let changedCount = 0;
  const output = input.replace(regex, (...args) => {
    const matched = args[0] as string;
    matchCount += 1;
    let rendered: string;
    if (isLiteral) {
      rendered = replacement;
    } else {
      const last = args[args.length - 1];
      const hasGroups = last !== null && typeof last === "object";
      const namedGroups = hasGroups ? (last as Record<string, string | undefined>) : undefined;
      const sourceIdx = hasGroups ? args.length - 2 : args.length - 1;
      const offset = args[sourceIdx - 1] as number;
      const source = args[sourceIdx] as string;
      const captures = args.slice(1, sourceIdx - 1) as (string | undefined)[];
      rendered = renderRegexReplacement(replacement, matched, captures, offset, source, namedGroups);
    }
    if (rendered !== matched) {
      changedCount += 1;
    }
    return rendered;
  });
  return { output, matchCount, changedCount };
}

export function findAndReplaceWithStats(
  input: string,
  find: string,
  replace: string,
  mode: FindReplaceMode,
  scope: FindReplaceScope = "all",
  wholeWord = false,
): FindReplaceStatsResult {
  if (find === "") {
    throw new Error("Find pattern cannot be empty.");
  }

  const replacement = unescapeReplacement(replace);
  let matchCount = 0;
  let changedCount = 0;
  let output: string;

  if (scope === "firstInText") {
    const { regex, isLiteral } = buildPattern(find, mode, false, wholeWord);
    const step = replaceWithStats(input, regex, replacement, isLiteral);
    output = step.output;
    matchCount = step.matchCount;
    changedCount = step.changedCount;
  } else if (scope === "firstPerLine") {
    const { regex, isLiteral } = buildPattern(find, mode, false, wholeWord);
    const parts = input.split(/(\r?\n)/);
    for (let i = 0; i < parts.length; i += 2) {
      const line = parts[i];
      const step = replaceWithStats(line, regex, replacement, isLiteral);
      parts[i] = step.output;
      matchCount += step.matchCount;
      changedCount += step.changedCount;
    }
    output = parts.join("");
  } else {
    const { regex, isLiteral } = buildPattern(find, mode, true, wholeWord);
    const step = replaceWithStats(input, regex, replacement, isLiteral);
    output = step.output;
    matchCount = step.matchCount;
    changedCount = step.changedCount;
  }

  return {
    output,
    message: `Replaced ${matchCount} match${matchCount === 1 ? "" : "es"}`,
    matchCount,
    changedCount,
  };
}

export function findAndReplace(
  input: string,
  find: string,
  replace: string,
  mode: FindReplaceMode,
  scope: FindReplaceScope = "all",
  wholeWord = false,
): ExecutionResult {
  const { output, message } = findAndReplaceWithStats(input, find, replace, mode, scope, wholeWord);
  return { output, message };
}
