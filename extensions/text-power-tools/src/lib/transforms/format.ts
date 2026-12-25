import { joinLines, splitLinesPreserveEmpty } from "../types";

export function padLines(input: string, direction: "start" | "end", length: number, fillString: string): string {
  if (!Number.isFinite(length) || Number.isNaN(length)) {
    throw new Error("The entered pad length is not a valid number.");
  }
  const pad = fillString || " ";
  return joinLines(
    splitLinesPreserveEmpty(input).map((line) =>
      direction === "start" ? line.padStart(length, pad) : line.padEnd(length, pad),
    ),
  );
}

export function affixLines(input: string, prefix: string, suffix: string): string {
  return joinLines(splitLinesPreserveEmpty(input).map((line) => `${prefix}${line}${suffix}`));
}

export function trimLines(input: string, direction: "start" | "end" | "both"): string {
  return joinLines(
    splitLinesPreserveEmpty(input).map((line) => {
      if (direction === "start") {
        return line.trimStart();
      }
      if (direction === "end") {
        return line.trimEnd();
      }
      return line.trim();
    }),
  );
}

export function formatContentAsTable(input: string, splitChar: string, padAlignChar: boolean): string {
  if (!splitChar) {
    throw new Error("Delimiter cannot be empty.");
  }
  const maxColumnLengths: number[] = [];
  const splitRows: string[][] = [];

  for (const line of splitLinesPreserveEmpty(input)) {
    const cells = line.split(splitChar).map((val) => val.trim());
    for (let i = 0; i < cells.length; i++) {
      if (maxColumnLengths.length === i) {
        maxColumnLengths.push(cells[i].length);
      } else if (maxColumnLengths[i] < cells[i].length) {
        maxColumnLengths[i] = cells[i].length;
      }
    }
    splitRows.push(cells);
  }

  const separator = padAlignChar ? ` ${splitChar} ` : splitChar;
  const outputLines = splitRows.map((cells) =>
    cells
      .map((cell, i) => cell.padEnd(maxColumnLengths[i], " "))
      .join(separator)
      .trimEnd(),
  );

  return joinLines(outputLines);
}

export function joinEveryNLines(input: string, lineCount: number | null, joinString: string): string {
  const lines = splitLinesPreserveEmpty(input);
  if (lineCount === null || Number.isNaN(lineCount) || lineCount < 2) {
    return lines.join(joinString);
  }
  if (!Number.isInteger(lineCount) || lineCount > 100) {
    throw new Error("Line count must be an integer between 2 and 100.");
  }
  const result: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i % lineCount === 0) {
      result.push(lines[i]);
    } else {
      result[result.length - 1] += joinString + lines[i];
    }
  }
  return joinLines(result);
}

export function splitLinesByString(input: string, splitString: string): string {
  if (!splitString) {
    throw new Error("Split string cannot be empty.");
  }
  const result: string[] = [];
  for (const line of splitLinesPreserveEmpty(input)) {
    result.push(...line.split(splitString));
  }
  return joinLines(result);
}
