import { countGraphemes, segmentGraphemes } from "../../text";
import { ExecutionResult, joinLines, splitLinesPreserveEmpty } from "../../types";

export type CountStatsMode =
  | "lineLengths"
  | "summary"
  | "words"
  | "uniqueWords"
  | "lineOccurrences"
  | "lineOccurrencesAdjacent"
  | "duplicateLineCount"
  | "wordFrequency"
  | "charFrequency"
  | "sequenceGaps";

let _wordSegmenter: Intl.Segmenter | undefined;
let _utf8Encoder: TextEncoder | undefined;

function getWordSegmenter(): Intl.Segmenter {
  return (_wordSegmenter ??= new Intl.Segmenter(undefined, { granularity: "word" }));
}

function getUtf8Encoder(): TextEncoder {
  return (_utf8Encoder ??= new TextEncoder());
}

function extractWords(text: string): string[] {
  const words: string[] = [];
  for (const segment of getWordSegmenter().segment(text)) {
    if (segment.isWordLike) {
      words.push(segment.segment);
    }
  }
  return words;
}

function normalizeKey(value: string, caseSensitive: boolean): string {
  return caseSensitive ? value : value.toLocaleLowerCase();
}

function formatFrequencyEntries(entries: Array<{ content: string; count: number }>): string {
  const maxNumberLength = entries.reduce((max, item) => {
    const len = item.count.toFixed().length;
    return len > max ? len : max;
  }, 0);

  return joinLines(entries.map((item) => `${item.count.toFixed().padStart(maxNumberLength, " ")}\t${item.content}`));
}

function countSortedEntries(
  items: Iterable<string>,
  caseSensitive: boolean,
  sortAlphaTieBreak: boolean,
): Array<{ content: string; count: number }> {
  const counter = new Map<string, { content: string; count: number }>();
  for (const item of items) {
    const key = normalizeKey(item, caseSensitive);
    const existing = counter.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counter.set(key, { content: item, count: 1 });
    }
  }

  const entries = Array.from(counter.values());
  entries.sort((a, b) => {
    const countDiff = b.count - a.count;
    if (countDiff !== 0 || !sortAlphaTieBreak) {
      return countDiff;
    }
    return a.content.localeCompare(b.content, undefined, {
      sensitivity: caseSensitive ? "variant" : "base",
    });
  });
  return entries;
}

export function countOccurrences(
  input: string,
  options: { onlyAdjacent: boolean; caseSensitive?: boolean },
): ExecutionResult {
  if (input === "") {
    return {
      output: "",
      message: "0 unique entry(ies)",
    };
  }
  const caseSensitive = options.caseSensitive ?? true;
  const lines = splitLinesPreserveEmpty(input);
  const finalCounts: Array<{ content: string; count: number }> = [];
  const currentCounter = new Map<string, { content: string; count: number }>();
  let lastKey: string | null = null;

  const flush = () => {
    if (currentCounter.size === 0) {
      return;
    }
    const sorted = Array.from(currentCounter.values()).sort((a, b) => b.count - a.count);
    finalCounts.push(...sorted);
    currentCounter.clear();
  };

  for (const line of lines) {
    const key = normalizeKey(line, caseSensitive);
    if (options.onlyAdjacent && lastKey !== key) {
      flush();
    }
    const existing = currentCounter.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      currentCounter.set(key, { content: line, count: 1 });
    }
    lastKey = key;
  }
  flush();

  return {
    output: formatFrequencyEntries(finalCounts),
    message: `${finalCounts.length} unique entry(ies)`,
  };
}

const INTEGER_TOKEN_REGEX = /^[+-]?\d+$/;

function compareBigInt(a: bigint, b: bigint): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function formatRange(start: bigint, end: bigint): string {
  return start === end ? start.toString() : `${start.toString()}–${end.toString()}`;
}

export function findSequenceGaps(input: string): ExecutionResult {
  if (!input.trim()) {
    return {
      output: "No integers found",
      message: "No integers found",
    };
  }

  const tokens = input.split(/[\s,;]+/).filter((t) => t.length > 0);
  const counts = new Map<bigint, number>();
  let totalIntegers = 0;
  let ignoredCount = 0;

  for (const token of tokens) {
    if (!INTEGER_TOKEN_REGEX.test(token)) {
      ignoredCount += 1;
      continue;
    }
    const value = BigInt(token);
    counts.set(value, (counts.get(value) ?? 0) + 1);
    totalIntegers += 1;
  }

  if (counts.size === 0) {
    return {
      output: "No integers found",
      message: "No integers found",
      warning: ignoredCount > 0 ? `Ignored ${ignoredCount} non-integer token(s).` : undefined,
    };
  }

  const sorted = Array.from(counts.keys()).sort(compareBigInt);
  const missingRanges: string[] = [];
  let missingCount = 0n;

  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (curr - prev > 1n) {
      missingRanges.push(formatRange(prev + 1n, curr - 1n));
      missingCount += curr - prev - 1n;
    }
  }

  const duplicates: string[] = [];
  for (const num of sorted) {
    const count = counts.get(num) ?? 0;
    if (count > 1) {
      duplicates.push(count === 2 ? num.toString() : `${num.toString()} (×${count})`);
    }
  }

  const minVal = sorted[0];
  const maxVal = sorted[sorted.length - 1];
  const lines = [
    `Range: ${formatRange(minVal, maxVal)} (${sorted.length} unique, ${totalIntegers} total)`,
    missingRanges.length > 0 ? `Missing (${missingCount.toString()}): ${missingRanges.join(", ")}` : "Missing: none",
    duplicates.length > 0 ? `Duplicates (${duplicates.length}): ${duplicates.join(", ")}` : "Duplicates: none",
  ];

  const warning = ignoredCount > 0 ? `Ignored ${ignoredCount} non-integer token(s).` : undefined;
  const message = `${missingCount.toString()} missing, ${duplicates.length} duplicate value(s)`;
  return warning ? { output: joinLines(lines), message, warning } : { output: joinLines(lines), message };
}

export function countStats(
  input: string,
  options: { mode: CountStatsMode; sensitivity?: "sensitive" | "insensitive"; readingWpm?: number },
): ExecutionResult {
  const caseSensitive = options.sensitivity !== "insensitive";
  const hasExplicitWpm = options.readingWpm !== undefined;
  const readingWpm = options.readingWpm ?? 200;
  if (!Number.isInteger(readingWpm) || readingWpm < 1) {
    throw new Error("Reading speed (WPM) must be a positive integer.");
  }

  switch (options.mode) {
    case "lineLengths": {
      if (!input) return { output: "" };
      const lines = splitLinesPreserveEmpty(input);
      let shortest = Infinity,
        longest = -1,
        first = 0,
        last = 0;
      lines.forEach((line, index) => {
        const length = countGraphemes(line);
        if (length < shortest) {
          shortest = length;
          first = index + 1;
        }
        if (length > longest) {
          longest = length;
          last = index + 1;
        }
      });
      return { output: `Shortest: line ${first} (${shortest})\nLongest: line ${last} (${longest})` };
    }
    case "summary": {
      const lines = input === "" ? [] : splitLinesPreserveEmpty(input);
      const nonEmptyLines = lines.filter((line) => line.trim().length > 0).length;
      const words = extractWords(input);
      const uniqueWords = new Set(words.map((word) => normalizeKey(word, caseSensitive))).size;
      const chars = input.length;
      const graphemes = countGraphemes(input);
      const bytes = getUtf8Encoder().encode(input).length;
      const readingMinutes = words.length === 0 ? 0 : Math.ceil(words.length / readingWpm);
      const summaryLines = [
        `Lines: ${lines.length}`,
        `Non-empty lines: ${nonEmptyLines}`,
        `Words: ${words.length}`,
        `Unique words: ${uniqueWords}`,
        `Characters: ${chars}`,
        `Graphemes: ${graphemes}`,
        `UTF-8 bytes: ${bytes}`,
      ];
      if (hasExplicitWpm || words.length > 0) {
        summaryLines.push(`Reading time: ${readingMinutes} min (${readingWpm} WPM)`);
      }

      return {
        output: joinLines(summaryLines),
        message: `${lines.length} line(s), ${words.length} word(s), ${graphemes} grapheme(s)`,
      };
    }

    case "words": {
      const count = extractWords(input).length;
      return {
        output: String(count),
        message: `${count} word(s)`,
      };
    }

    case "uniqueWords": {
      const words = extractWords(input);
      const seen = new Map<string, string>();
      for (const word of words) {
        const key = normalizeKey(word, caseSensitive);
        if (!seen.has(key)) {
          seen.set(key, word);
        }
      }
      const uniqueList = Array.from(seen.values());
      if (uniqueList.length === 0) {
        return {
          output: "0 unique words",
          message: "0 unique word(s)",
        };
      }
      return {
        output: `${uniqueList.length} unique word(s):\n${joinLines(uniqueList)}`,
        message: `${uniqueList.length} unique word(s)`,
      };
    }

    case "lineOccurrences":
      return countOccurrences(input, { onlyAdjacent: false, caseSensitive });

    case "lineOccurrencesAdjacent":
      return countOccurrences(input, { onlyAdjacent: true, caseSensitive });

    case "duplicateLineCount": {
      if (input === "") {
        return {
          output: "",
          message: "0 duplicate line(s)",
        };
      }
      const entries = countSortedEntries(splitLinesPreserveEmpty(input), caseSensitive, false).filter(
        (entry) => entry.count > 1,
      );
      if (entries.length === 0) {
        return {
          output: "",
          message: "0 duplicate line(s)",
        };
      }
      const totalDuplicateLines = entries.reduce((sum, entry) => sum + entry.count, 0);
      return {
        output: formatFrequencyEntries(entries),
        message: `${entries.length} unique duplicate line(s) (${totalDuplicateLines} total duplicate lines)`,
      };
    }

    case "wordFrequency": {
      const words = extractWords(input);
      if (words.length === 0) {
        return {
          output: "",
          message: "0 unique word(s)",
        };
      }
      const entries = countSortedEntries(words, caseSensitive, true);
      return {
        output: formatFrequencyEntries(entries),
        message: `${entries.length} unique word(s)`,
      };
    }

    case "charFrequency": {
      const graphemes = segmentGraphemes(input).filter((g) => g !== "\r" && g !== "\n" && g !== "\r\n");
      if (graphemes.length === 0) {
        return {
          output: "",
          message: "0 unique character(s)",
        };
      }
      const entries = countSortedEntries(graphemes, caseSensitive, true);
      return {
        output: formatFrequencyEntries(entries),
        message: `${entries.length} unique character(s)`,
      };
    }

    case "sequenceGaps":
      return findSequenceGaps(input);
  }
}
