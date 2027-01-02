import { splitIntoWords } from "../../text";

export function splitWords(input: string): string[] {
  return splitIntoWords(input, /[^\p{L}\p{N}]+/gu);
}

export function splitWordsPreservePunctuation(input: string): string[] {
  return splitIntoWords(input, /[^\p{L}\p{P}\p{N}]+/gu);
}

export function parseDictionaryTerms(raw?: string): string[] {
  if (!raw) {
    return [];
  }
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      terms.push(trimmed);
    }
  }
  return terms;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isWordChar(ch: string): boolean {
  return ch !== "" && /[\p{L}\p{N}]/u.test(ch);
}

function isUpper(ch: string): boolean {
  return ch !== "" && /\p{Lu}/u.test(ch);
}

function isLower(ch: string): boolean {
  return ch !== "" && /\p{Ll}/u.test(ch);
}

function isAllUpperLetters(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  return letters.length > 0 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
}

export interface DictionaryWordToken {
  word: string;
  isDictionary: boolean;
}

/**
 * Splits text into word tokens while keeping configured dictionary terms (acronyms or compound words)
 * intact at word or camelCase boundaries.
 */
export function tokenizeWordsWithDictionary(
  input: string,
  separator: RegExp,
  dictionary: readonly string[],
): DictionaryWordToken[] {
  const unique = Array.from(new Set(dictionary.map((t) => t.trim()).filter(Boolean))).sort(
    (a, b) => b.length - a.length,
  );
  if (unique.length === 0) {
    return splitIntoWords(input, separator).map((word) => ({ word, isDictionary: false }));
  }

  const canonical = new Map(unique.map((t) => [t.toLowerCase(), t]));
  const pattern = new RegExp(unique.map(escapeRegExp).join("|"), "giu");
  const startsWithTerm = (slice: string): boolean => {
    const lower = slice.toLowerCase();
    return unique.some((term) => lower.startsWith(term.toLowerCase()));
  };

  const tokens: DictionaryWordToken[] = [];
  let cursor = 0;
  let searchFrom = 0;

  while (searchFrom < input.length) {
    pattern.lastIndex = searchFrom;
    const match = pattern.exec(input);
    if (!match) {
      break;
    }
    const start = match.index;
    const end = start + match[0].length;
    const prev = start > 0 ? input[start - 1] : "";
    const next = end < input.length ? input[end] : "";
    const nextNext = end + 1 < input.length ? input[end + 1] : "";
    const matchedText = match[0];

    const validLeft =
      start === 0 ||
      !isWordChar(prev) ||
      (isLower(prev) && isUpper(matchedText[0])) ||
      (isUpper(prev) && matchedText.length > 0 && start > 0 && isAllUpperLetters(matchedText));
    const validRight =
      end === input.length ||
      !isWordChar(next) ||
      (isUpper(next) && (!isAllUpperLetters(matchedText) || isLower(nextNext) || startsWithTerm(input.slice(end))));

    if (!validLeft || !validRight) {
      searchFrom = start + 1;
      continue;
    }

    if (start > cursor) {
      const before = input.slice(cursor, start);
      for (const word of splitIntoWords(before, separator)) {
        tokens.push({ word, isDictionary: false });
      }
    }

    tokens.push({
      word: canonical.get(matchedText.toLowerCase()) ?? matchedText,
      isDictionary: true,
    });
    cursor = end;
    searchFrom = end;
  }

  if (cursor < input.length) {
    for (const word of splitIntoWords(input.slice(cursor), separator)) {
      tokens.push({ word, isDictionary: false });
    }
  }

  return tokens;
}

export function splitWordsWithDictionary(input: string, separator: RegExp, dictionary: readonly string[]): string[] {
  return tokenizeWordsWithDictionary(input, separator, dictionary).map((t) => t.word);
}
