import { parseCsvRows, columnValues } from "../csv";
import { joinLines, splitLinesPreserveEmpty } from "../../types";

export type DeduplicateMode =
  "removeAll" | "removeAdjacent" | "keepDuplicates" | "keepDuplicatesAdjacent" | "keepUniques";

function normalizeKey(value: string, caseSensitive: boolean): string {
  return caseSensitive ? value : value.toLocaleLowerCase();
}

export function removeDuplicates(input: string, options: { onlyAdjacent: boolean; caseSensitive: boolean }): string {
  const result: string[] = [];
  const seenNormalized = new Set<string>();
  let lastNormalized: string | null = null;

  for (const line of splitLinesPreserveEmpty(input)) {
    const norm = normalizeKey(line, options.caseSensitive);
    if (options.onlyAdjacent) {
      if (lastNormalized !== norm) {
        result.push(line);
        lastNormalized = norm;
      }
    } else if (!seenNormalized.has(norm)) {
      result.push(line);
      seenNormalized.add(norm);
    }
  }

  return joinLines(result);
}

export function keepOnly(
  input: string,
  options: { what: "duplicates" | "uniques"; onlyAdjacent: boolean; caseSensitive: boolean },
): string {
  const lines = splitLinesPreserveEmpty(input);
  const result: string[] = [];

  if (options.onlyAdjacent) {
    let runStart = 0;
    while (runStart < lines.length) {
      const key = normalizeKey(lines[runStart], options.caseSensitive);
      let runEnd = runStart + 1;
      while (runEnd < lines.length) {
        const nextKey = normalizeKey(lines[runEnd], options.caseSensitive);
        if (nextKey !== key) {
          break;
        }
        runEnd++;
      }
      const runLength = runEnd - runStart;
      if (options.what === "duplicates" && runLength >= 2) {
        result.push(lines[runStart + 1]);
      }
      runStart = runEnd;
    }
    return joinLines(result);
  }

  const counter = new Map<string, number>();
  for (const line of lines) {
    const norm = normalizeKey(line, options.caseSensitive);
    const next = (counter.get(norm) ?? 0) + 1;
    counter.set(norm, next);
    if (options.what === "duplicates" && next === 2) {
      result.push(line);
    }
  }

  if (options.what === "uniques") {
    for (const line of lines) {
      const norm = normalizeKey(line, options.caseSensitive);
      if (counter.get(norm) === 1) {
        result.push(line);
      }
    }
  }

  return joinLines(result);
}

function resolveDelimiter(delimiter: string | undefined): string {
  if (!delimiter) {
    return "";
  }
  return delimiter.replace(/\\t/g, "\t");
}

function buildRowKeys(
  rows: Array<{ raw: string; fields: string[] }>,
  cols: number[],
  caseSensitive: boolean,
): string[] {
  return rows.map((row, rowIndex) => {
    const parts = cols.map((col) => {
      if (col < 1) {
        throw new Error("Column must be a positive integer.");
      }
      if (col > row.fields.length) {
        throw new Error(`Missing column ${col} in record ${rowIndex + 1}`);
      }
      return normalizeKey(row.fields[col - 1], caseSensitive);
    });
    return parts.length === 1 ? parts[0] : JSON.stringify(parts);
  });
}

export function deduplicateLines(
  input: string,
  options: {
    keyColumn?: number;
    keyColumns?: number[];
    delimiter?: string;
    last?: boolean;
    mode: DeduplicateMode;
    sensitivity?: "sensitive" | "insensitive";
  },
): string {
  const caseSensitive = options.sensitivity !== "insensitive";
  const cols =
    options.keyColumns && options.keyColumns.length > 0
      ? options.keyColumns
      : options.keyColumn !== undefined
        ? [options.keyColumn]
        : [];
  const delim = resolveDelimiter(options.delimiter);

  if (cols.length > 0 || options.last) {
    const targetCols = cols.length > 0 ? cols : [1];
    const rows =
      cols.length === 0
        ? splitLinesPreserveEmpty(input).map((raw) => ({ raw, fields: [raw] }))
        : delim
          ? splitLinesPreserveEmpty(input).map((raw) => ({ raw, fields: raw.split(delim) }))
          : parseCsvRows(input);
    const keys =
      cols.length === 0
        ? columnValues(rows, 1).map((key) => normalizeKey(key, caseSensitive))
        : buildRowKeys(rows, targetCols, caseSensitive);
    const adjacent = options.mode === "removeAdjacent" || options.mode === "keepDuplicatesAdjacent";
    const seen = new Map<string, number>();
    const keep = new Set<number>();
    for (let i = 0; i < rows.length; i++) {
      const key = keys[i];
      if (adjacent && i && key !== keys[i - 1]) seen.clear();
      const prev = seen.get(key);
      if (prev === undefined) {
        if (!options.mode.startsWith("keepDuplicates")) keep.add(i);
      } else if (options.mode === "keepUniques") {
        keep.delete(prev);
      } else if (options.mode.startsWith("keepDuplicates")) {
        if (!keep.has(prev)) keep.add(i);
        else continue;
      } else if (options.last) {
        keep.delete(prev);
        keep.add(i);
      }
      seen.set(key, i);
    }
    return joinLines(rows.filter((_, i) => keep.has(i)).map((row) => row.raw));
  }
  switch (options.mode) {
    case "removeAdjacent":
      return removeDuplicates(input, { onlyAdjacent: true, caseSensitive });
    case "keepDuplicates":
      return keepOnly(input, { what: "duplicates", onlyAdjacent: false, caseSensitive });
    case "keepDuplicatesAdjacent":
      return keepOnly(input, { what: "duplicates", onlyAdjacent: true, caseSensitive });
    case "keepUniques":
      return keepOnly(input, { what: "uniques", onlyAdjacent: false, caseSensitive });
    case "removeAll":
    default:
      return removeDuplicates(input, { onlyAdjacent: false, caseSensitive });
  }
}
