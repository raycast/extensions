import stripAnsi from "strip-ansi";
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
  const counter = new Map<string, number>();
  let lastNormalized: string | null = null;

  for (const line of lines) {
    const norm = options.caseSensitive ? line : line.toLocaleLowerCase();
    if (options.onlyAdjacent && norm !== lastNormalized) {
      counter.clear();
    }
    const next = (counter.get(norm) ?? 0) + 1;
    counter.set(norm, next);
    if (options.what === "duplicates" && next === 2) {
      result.push(line);
    }
    lastNormalized = norm;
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
  if (!Number.isFinite(amount) || Number.isNaN(amount)) {
    throw new Error("Line count must be a valid number.");
  }
  if (unit === "percentage" && (amount < 1 || amount > 99)) {
    throw new Error("Percentage must be between 1 and 99.");
  }
  if (unit === "integer" && amount < 1) {
    throw new Error("Line count must be a positive number.");
  }

  const allLines = splitLinesPreserveEmpty(input);
  if (allLines.length === 0) {
    return "";
  }

  const countToKeep = unit === "percentage" ? Math.floor(allLines.length * (amount / 100)) : Math.floor(amount);
  if (countToKeep <= 0) {
    return "";
  }
  if (countToKeep >= allLines.length) {
    return joinLines(allLines);
  }

  const kept = new Set<number>();
  while (kept.size < countToKeep) {
    kept.add(Math.floor(Math.random() * allLines.length));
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
  return input.repeat(count);
}
