export const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function segmentGraphemes(text: string): string[] {
  return Array.from(graphemeSegmenter.segment(text), (s) => s.segment);
}

export function countGraphemes(text: string): number {
  let count = 0;
  for (const _ of graphemeSegmenter.segment(text)) {
    void _;
    count++;
  }
  return count;
}

const WORD_BOUNDARY_PATTERNS: Array<[RegExp, string]> = [
  [/(\p{Ll}|\p{Lo}|\p{N})(\p{Lu}|\p{Lt})/gu, "$1\0$2"],
  [/(\p{Lu}|\p{Lt})((?:\p{Lu}|\p{Lt})(?:\p{Ll}|\p{Lo}))/gu, "$1\0$2"],
];

/** Splits text into words on camel-case boundaries and on every run matching `separator`. */
export function splitIntoWords(input: string, separator: RegExp): string[] {
  let text = input;
  for (const [pattern, replacement] of WORD_BOUNDARY_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  return text.replace(separator, "\0").split("\0").filter(Boolean);
}

/** Normalizes and validates a BCP 47 locale tag, returning undefined for empty or invalid tags. */
export function normalizeLocale(raw: string | undefined): string | undefined {
  const candidate = raw?.trim().replace(/_/g, "-") ?? "";
  if (!candidate) {
    return undefined;
  }
  try {
    return Intl.getCanonicalLocales(candidate)[0];
  } catch {
    return undefined;
  }
}

/** Returns a markdown backtick fence guaranteed to be longer than any backtick run inside `content`. */
export function getSafeFence(content: string): string {
  let maxLen = 2;
  for (const match of content.matchAll(/`+/g)) {
    if (match[0].length > maxLen) {
      maxLen = match[0].length;
    }
  }
  return "`".repeat(maxLen + 1);
}
