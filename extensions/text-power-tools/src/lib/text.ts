let _graphemeSegmenter: Intl.Segmenter | undefined;

export function getGraphemeSegmenter(): Intl.Segmenter {
  return (_graphemeSegmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" }));
}

export function segmentGraphemes(text: string): string[] {
  return Array.from(getGraphemeSegmenter().segment(text), (s) => s.segment);
}

export function countGraphemes(text: string): number {
  let count = 0;
  for (const _ of getGraphemeSegmenter().segment(text)) {
    void _;
    count++;
  }
  return count;
}

/** Splits text into words on camel-case boundaries and on every run matching `separator`. */
export function splitIntoWords(input: string, separator: RegExp): string[] {
  const wordBoundaryPatterns: Array<[RegExp, string]> = [
    [/(\p{Ll}|\p{Lo}|\p{N})(\p{Lu}|\p{Lt})/gu, "$1\0$2"],
    [/(\p{Lu}|\p{Lt})((?:\p{Lu}|\p{Lt})(?:\p{Ll}|\p{Lo}))/gu, "$1\0$2"],
  ];
  let text = input;
  for (const [pattern, replacement] of wordBoundaryPatterns) {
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

export type LineEndingKind = "none" | "LF" | "CRLF" | "CR" | "mixed";

export interface InputStats {
  lines: number;
  chars: number;
  utf8Bytes: number;
  lineEnding: LineEndingKind;
}

const MAX_INPUT_STATS_CACHE = 32;
const _inputStatsCache = new Map<string, InputStats>();
let _utf8Encoder: TextEncoder | undefined;

function computeUtf8Bytes(text: string): number {
  if (typeof Buffer !== "undefined" && typeof Buffer.byteLength === "function") {
    return Buffer.byteLength(text, "utf8");
  }
  return (_utf8Encoder ??= new TextEncoder()).encode(text).length;
}

/**
 * Computes line count (properly counting LF, CRLF, and standalone CR),
 * UTF-16 char length, UTF-8 byte length, and line-ending style.
 * Results are memoized in a bounded cache keyed by exact string equality.
 */
export function getInputStats(text: string): InputStats {
  const cached = _inputStatsCache.get(text);
  if (cached) {
    // Refresh insertion order for LRU eviction.
    _inputStatsCache.delete(text);
    _inputStatsCache.set(text, cached);
    return cached;
  }

  let lines = 0;
  let hasLf = false;
  let hasCrlf = false;
  let hasCr = false;

  if (text.length > 0) {
    let breaks = 0;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      if (code === 13) {
        if (i + 1 < text.length && text.charCodeAt(i + 1) === 10) {
          hasCrlf = true;
          i += 1;
        } else {
          hasCr = true;
        }
        breaks += 1;
      } else if (code === 10) {
        hasLf = true;
        breaks += 1;
      }
    }
    lines = breaks + 1;
  }

  const kinds = Number(hasLf) + Number(hasCrlf) + Number(hasCr);
  let lineEnding: LineEndingKind = "none";
  if (kinds > 1) {
    lineEnding = "mixed";
  } else if (hasCrlf) {
    lineEnding = "CRLF";
  } else if (hasCr) {
    lineEnding = "CR";
  } else if (hasLf) {
    lineEnding = "LF";
  }

  const stats: InputStats = {
    lines,
    chars: text.length,
    utf8Bytes: computeUtf8Bytes(text),
    lineEnding,
  };

  if (_inputStatsCache.size >= MAX_INPUT_STATS_CACHE) {
    const oldestKey = _inputStatsCache.keys().next().value;
    if (oldestKey !== undefined) {
      _inputStatsCache.delete(oldestKey);
    }
  }
  _inputStatsCache.set(text, stats);
  return stats;
}
