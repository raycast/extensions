import { getGraphemeSegmenter, normalizeLocale } from "../../text";
import { parseCsvRows } from "../csv";
import { joinLines, splitLinesPreserveEmpty } from "../../types";

export type WordSortMethod = "alphabetical" | "alphabeticalInsensitive" | "natural" | "length" | "lastChar" | "shuffle";

function lastGrapheme(text: string): string {
  let last = "";
  for (const seg of getGraphemeSegmenter().segment(text)) {
    last = seg.segment;
  }
  return last;
}

let _wordSegmenter: Intl.Segmenter | undefined;

export function getWordSegmenter(): Intl.Segmenter {
  return (_wordSegmenter ??= new Intl.Segmenter(undefined, { granularity: "word" }));
}

export function countWords(text: string): number {
  let count = 0;
  for (const segment of getWordSegmenter().segment(text)) {
    if (segment.isWordLike) {
      count++;
    }
  }
  return count;
}

export function sliceFromGrapheme(text: string, startIndex: number): string {
  if (startIndex <= 0) {
    return text;
  }
  let i = 0;
  for (const seg of getGraphemeSegmenter().segment(text)) {
    if (i === startIndex) {
      return text.slice(seg.index);
    }
    i++;
  }
  return "";
}

export function compareNumbers<T extends number | bigint>(a: T, b: T): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function shuffleArray(array: string[]): void {
  let currentIndex = array.length;
  while (currentIndex !== 0) {
    const randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex -= 1;
    const temp = array[currentIndex];
    array[currentIndex] = array[randomIndex];
    array[randomIndex] = temp;
  }
}

export function transformParagraphs(input: string, transform: (paragraph: string) => string): string {
  const lines = splitLinesPreserveEmpty(input);
  const output: string[] = [];
  let start = 0;
  for (let i = 0; i <= lines.length; i++) {
    if (i === lines.length || !lines[i].trim()) {
      if (start < i) output.push(transform(joinLines(lines.slice(start, i))));
      if (i < lines.length) output.push(lines[i]);
      start = i + 1;
    }
  }
  return joinLines(output);
}

export function reverseLines(input: string, paragraphs = false, fixedHeaderLines = 0, fixedFooterLines = 0): string {
  if (!Number.isInteger(fixedHeaderLines) || fixedHeaderLines < 0) {
    throw new Error("Fixed header lines must be a non-negative integer.");
  }
  if (!Number.isInteger(fixedFooterLines) || fixedFooterLines < 0) {
    throw new Error("Fixed footer lines must be a non-negative integer.");
  }
  if (fixedHeaderLines > 0 || fixedFooterLines > 0) {
    const lines = splitLinesPreserveEmpty(input);
    if (fixedHeaderLines + fixedFooterLines >= lines.length) {
      return input;
    }
    const end = lines.length - fixedFooterLines;
    const header = lines.slice(0, fixedHeaderLines);
    const middle = joinLines(lines.slice(fixedHeaderLines, end));
    const footer = lines.slice(end);
    const reversedMiddle = paragraphs
      ? transformParagraphs(middle, (p) => reverseLines(p, false))
      : reverseLines(middle);
    return joinLines([...header, reversedMiddle, ...footer]);
  }
  if (paragraphs) return transformParagraphs(input, (p) => reverseLines(p, false));
  const lines = [...splitLinesPreserveEmpty(input)];
  lines.reverse();
  return joinLines(lines);
}

export type SortKeyType = "text" | "number" | "natural";

export interface ColumnSortKey {
  column: number;
  type: SortKeyType;
  direction: "asc" | "desc";
}

const DECIMAL_KEY_REGEX = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

export function parseSortKeysSpec(spec: string): ColumnSortKey[] {
  const trimmed = spec.trim();
  if (!trimmed) {
    throw new Error("Sort keys cannot be empty.");
  }
  const keys: ColumnSortKey[] = [];
  for (const rawPart of trimmed.split(",")) {
    const part = rawPart.trim();
    if (!part) {
      throw new Error("Sort keys cannot contain empty entries.");
    }
    const segments = part.split(":").map((s) => s.trim());
    if (segments.length > 3) {
      throw new Error(`Invalid sort key "${part}". Expected format: column:type:direction (e.g. 1:text:asc).`);
    }
    const colRaw = segments[0];
    if (!/^\d+$/.test(colRaw)) {
      throw new Error(`Invalid sort key column "${colRaw}". Expected a positive integer.`);
    }
    const column = Number(colRaw);
    if (!Number.isSafeInteger(column) || column < 1) {
      throw new Error(`Sort key column "${colRaw}" must be a positive integer.`);
    }

    const typeRaw = (segments[1] || "text").toLowerCase();
    let type: SortKeyType;
    if (typeRaw === "text") {
      type = "text";
    } else if (typeRaw === "number" || typeRaw === "num") {
      type = "number";
    } else if (typeRaw === "natural") {
      type = "natural";
    } else {
      throw new Error(`Invalid sort key type "${segments[1]}". Expected text, number, or natural.`);
    }

    const dirRaw = (segments[2] || "asc").toLowerCase();
    let direction: "asc" | "desc";
    if (dirRaw === "asc" || dirRaw === "ascending") {
      direction = "asc";
    } else if (dirRaw === "desc" || dirRaw === "descending") {
      direction = "desc";
    } else {
      throw new Error(`Invalid sort key direction "${segments[2]}". Expected asc or desc.`);
    }

    keys.push({ column, type, direction });
  }
  return keys;
}

export function sortByColumns(
  input: string,
  keys: ColumnSortKey[],
  options?: { caseSensitive?: boolean; locale?: string; delimiter?: string },
): string {
  if (keys.length === 0) {
    return input;
  }
  if (input === "") {
    return "";
  }
  const caseSensitive = options?.caseSensitive ?? true;
  const safeLocale = normalizeLocale(options?.locale);
  const delim = options?.delimiter ? options.delimiter.replace(/\\t/g, "\t") : "";

  const rows = delim
    ? splitLinesPreserveEmpty(input).map((raw) => ({ raw, fields: raw.split(delim) }))
    : parseCsvRows(input);

  const textCollator = caseSensitive
    ? new Intl.Collator(safeLocale, { sensitivity: "variant", caseFirst: "upper" })
    : new Intl.Collator(safeLocale, { sensitivity: "accent" });
  const naturalCollator = new Intl.Collator(safeLocale, {
    numeric: true,
    sensitivity: caseSensitive ? "variant" : "base",
  });

  const decorated = rows.map((row, index) => ({ row, index }));
  decorated.sort((a, b) => {
    for (const key of keys) {
      const idx = key.column - 1;
      const valA = a.row.fields[idx] ?? "";
      const valB = b.row.fields[idx] ?? "";
      let cmp = 0;

      if (key.type === "number") {
        const trimA = valA.trim();
        const trimB = valB.trim();
        const numA = DECIMAL_KEY_REGEX.test(trimA) ? Number(trimA) : null;
        const numB = DECIMAL_KEY_REGEX.test(trimB) ? Number(trimB) : null;
        if (numA !== null && numB !== null) {
          cmp = compareNumbers(numA, numB);
        } else if (numA !== null) {
          cmp = -1;
        } else if (numB !== null) {
          cmp = 1;
        } else {
          cmp = textCollator.compare(valA, valB);
        }
      } else if (key.type === "natural") {
        cmp = naturalCollator.compare(valA, valB);
      } else {
        cmp = textCollator.compare(valA, valB);
      }

      if (cmp !== 0) {
        return key.direction === "desc" ? -cmp : cmp;
      }
    }
    return a.index - b.index;
  });

  return joinLines(decorated.map((item) => item.row.raw));
}

export function shuffleLines(input: string, first = 0, last = 0): string {
  const lines = splitLinesPreserveEmpty(input);
  if (first < 0 || last < 0 || first + last > lines.length) throw new Error("Fixed lines must fit within the input.");
  const end = lines.length - last;
  const middle = lines.slice(first, end);
  shuffleArray(middle);
  return joinLines([...lines.slice(0, first), ...middle, ...lines.slice(end)]);
}

export function sortLinesAtColumn(
  input: string,
  caseSensitive: boolean,
  direction: "ascending" | "descending",
  column1Based = 1,
  locale?: string,
): string {
  if (!Number.isInteger(column1Based) || column1Based < 1) {
    throw new Error("Column must be a positive integer.");
  }
  const dir = direction === "descending" ? -1 : 1;
  const colIndex = Math.max(0, column1Based - 1);
  const safeLocale = normalizeLocale(locale);
  const collator = caseSensitive
    ? new Intl.Collator(safeLocale, { sensitivity: "variant", caseFirst: "upper" })
    : new Intl.Collator(safeLocale, { sensitivity: "accent" });

  const mapped = splitLinesPreserveEmpty(input).map((line) => ({ line, col: sliceFromGrapheme(line, colIndex) }));
  mapped.sort((a, b) => {
    const cmp = a.col === "" && b.col === "" ? collator.compare(a.line, b.line) : collator.compare(a.col, b.col);
    return cmp * dir;
  });
  return joinLines(mapped.map((item) => item.line));
}

export function sortLineWords(
  input: string,
  method: WordSortMethod,
  direction: "ascending" | "descending",
  separator?: string,
  locale?: string,
  preservePunctuation = false,
): string {
  const dir = direction === "descending" ? -1 : 1;
  const safeLocale = normalizeLocale(locale);
  let variantCollator: Intl.Collator | undefined;
  let naturalCollator: Intl.Collator | undefined;
  const getVariantCollator = () =>
    (variantCollator ??= new Intl.Collator(safeLocale, { sensitivity: "variant", caseFirst: "upper" }));
  const getNaturalCollator = () =>
    (naturalCollator ??= new Intl.Collator(safeLocale, { numeric: true, sensitivity: "base" }));

  const compareTokens = (a: string, b: string): number => {
    switch (method) {
      case "alphabeticalInsensitive":
        return a.localeCompare(b, safeLocale, { sensitivity: "base" }) * dir;
      case "natural":
        return getNaturalCollator().compare(a, b) * dir;
      case "length": {
        const lenDiff = compareNumbers(a.length, b.length);
        return (lenDiff !== 0 ? lenDiff : getVariantCollator().compare(a, b)) * dir;
      }
      case "lastChar": {
        const lastDiff = getVariantCollator().compare(lastGrapheme(a), lastGrapheme(b));
        return (lastDiff !== 0 ? lastDiff : getVariantCollator().compare(a, b)) * dir;
      }
      case "alphabetical":
      default:
        return getVariantCollator().compare(a, b) * dir;
    }
  };

  const sortTokens = (tokens: string[]): void => {
    if (method === "shuffle") {
      shuffleArray(tokens);
    } else {
      tokens.sort(compareTokens);
    }
  };

  const hasCustomSeparator = separator !== undefined && separator !== "";
  const lines = splitLinesPreserveEmpty(input).map((line) => {
    let prefix = "",
      suffix = "";
    if (preservePunctuation) {
      prefix = line.match(/^[\p{P}\s]+/u)?.[0] ?? "";
      line = line.slice(prefix.length);
      suffix = line.match(/[\p{P}\s]+$/u)?.[0] ?? "";
      line = line.slice(0, line.length - suffix.length);
      if (!line) return prefix + suffix;
    }
    if (hasCustomSeparator) {
      if (line === "") {
        return "";
      }
      const tokens = line.split(separator).map((token) => token.trim());
      sortTokens(tokens);
      return prefix + tokens.join(separator) + suffix;
    }
    const trimmed = line.trim();
    if (trimmed === "") {
      return "";
    }
    const tokens = trimmed.split(/\s+/);
    sortTokens(tokens);
    return prefix + tokens.join(" ") + suffix;
  });

  return joinLines(lines);
}
