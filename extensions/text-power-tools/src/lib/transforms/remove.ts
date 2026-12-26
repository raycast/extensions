import stripAnsi from "strip-ansi";
import { MAX_OUTPUT_CHARS } from "../params";
import { joinLines, splitLinesPreserveEmpty } from "../types";

export function removeNewLines(input: string, trimWhitespace: boolean): string {
  const lines = splitLinesPreserveEmpty(input);
  return lines.map((line) => (trimWhitespace ? line.trim() : line)).join("");
}

export function replaceWhitespaceWithSingleSpace(input: string): string {
  return joinLines(splitLinesPreserveEmpty(input).map((line) => line.replace(/\s+/g, " ")));
}

export function replaceNewLinesAndWhitespaceWithSingleSpace(input: string): string {
  return input.replace(/\s+/g, " ");
}

export function removeDuplicates(input: string, options: { onlyAdjacent: boolean; caseSensitive: boolean }): string {
  const result: string[] = [];
  const seenNormalized = new Set<string>();
  let lastNormalized: string | null = null;

  for (const line of splitLinesPreserveEmpty(input)) {
    const norm = options.caseSensitive ? line : line.toLocaleLowerCase();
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
      const key = options.caseSensitive ? lines[runStart] : lines[runStart].toLocaleLowerCase();
      let runEnd = runStart + 1;
      while (runEnd < lines.length) {
        const nextKey = options.caseSensitive ? lines[runEnd] : lines[runEnd].toLocaleLowerCase();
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
    const norm = options.caseSensitive ? line : line.toLocaleLowerCase();
    const next = (counter.get(norm) ?? 0) + 1;
    counter.set(norm, next);
    if (options.what === "duplicates" && next === 2) {
      result.push(line);
    }
  }

  if (options.what === "uniques") {
    for (const line of lines) {
      const norm = options.caseSensitive ? line : line.toLocaleLowerCase();
      if (counter.get(norm) === 1) {
        result.push(line);
      }
    }
  }

  return joinLines(result);
}

export function keepRandomLines(input: string, amount: number, unit: "integer" | "percentage"): string {
  if (!Number.isFinite(amount)) {
    throw new Error("Line count must be a valid number.");
  }
  if (unit === "percentage" && (amount < 1 || amount > 99)) {
    throw new Error("Percentage must be between 1 and 99.");
  }
  if (unit === "integer" && amount < 1) {
    throw new Error("Line count must be a positive number.");
  }

  const allLines = splitLinesPreserveEmpty(input);
  const countToKeep = unit === "percentage" ? Math.floor(allLines.length * (amount / 100)) : Math.floor(amount);
  if (countToKeep <= 0) {
    return "";
  }
  if (countToKeep >= allLines.length) {
    return joinLines(allLines);
  }

  const kept = new Set<number>();
  const n = allLines.length;
  for (let j = n - countToKeep; j < n; j++) {
    const t = Math.floor(Math.random() * (j + 1));
    kept.add(kept.has(t) ? j : t);
  }

  return joinLines(
    Array.from(kept)
      .sort((a, b) => a - b)
      .map((i) => allLines[i]),
  );
}

export function removeEmptyOrBlankLines(
  input: string,
  options: { type: "empty" | "blank"; onlySurplus: boolean },
): string {
  const result: string[] = [];
  let prevRemoved = false;

  for (const line of splitLinesPreserveEmpty(input)) {
    const shouldRemove = options.type === "blank" ? !line || /^\s+$/.test(line) : !line;
    if (!shouldRemove || (shouldRemove && !prevRemoved && options.onlySurplus)) {
      result.push(line);
    }
    prevRemoved = shouldRemove;
  }

  return joinLines(result);
}

export function removeControlCharacters(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

export function removeAnsiEscapeCodes(input: string): string {
  return stripAnsi(input);
}

export function repeatText(input: string, count: number): string {
  if (!Number.isInteger(count) || count < 2) {
    throw new Error("Repeat count must be an integer of at least 2.");
  }
  if (input.length * count > MAX_OUTPUT_CHARS) {
    throw new Error("Result would be too large to generate.");
  }
  return input.repeat(count);
}
