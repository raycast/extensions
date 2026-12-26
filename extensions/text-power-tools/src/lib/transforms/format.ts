import { MAX_OUTPUT_CHARS, MAX_PAD_LENGTH } from "../params";
import { countGraphemes, segmentGraphemes } from "../text";
import { joinLines, splitLinesPreserveEmpty } from "../types";

export function padLines(input: string, direction: "start" | "end", length: number, fillString: string): string {
  if (!Number.isFinite(length)) {
    throw new Error("The entered pad length is not a valid number.");
  }
  if (length < 0) {
    throw new Error("Pad length cannot be negative.");
  }
  if (length > MAX_PAD_LENGTH) {
    throw new Error(`Pad length cannot exceed ${MAX_PAD_LENGTH}.`);
  }
  const lines = splitLinesPreserveEmpty(input);
  const pad = fillString || " ";
  const padGraphemes = segmentGraphemes(pad);
  if (
    Math.max(length, 0) * lines.length * Math.max(1, Math.ceil(pad.length / padGraphemes.length)) >
    MAX_OUTPUT_CHARS
  ) {
    throw new Error("Result would be too large to generate.");
  }
  const makePad = (needed: number): string => {
    const fullRepeats = Math.floor(needed / padGraphemes.length);
    const remainder = needed % padGraphemes.length;
    return pad.repeat(fullRepeats) + (remainder > 0 ? padGraphemes.slice(0, remainder).join("") : "");
  };
  return joinLines(
    lines.map((line) => {
      const needed = length - countGraphemes(line);
      if (needed <= 0) {
        return line;
      }
      const padding = makePad(needed);
      return direction === "start" ? `${padding}${line}` : `${line}${padding}`;
    }),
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
  const splitRows: Array<Array<{ text: string; width: number }>> = [];

  for (const line of splitLinesPreserveEmpty(input)) {
    const cells = line.split(splitChar).map((val) => {
      const text = val.trim();
      return { text, width: countGraphemes(text) };
    });
    for (let i = 0; i < cells.length; i++) {
      if (maxColumnLengths.length === i) {
        maxColumnLengths.push(cells[i].width);
      } else if (maxColumnLengths[i] < cells[i].width) {
        maxColumnLengths[i] = cells[i].width;
      }
    }
    splitRows.push(cells);
  }

  const shouldPadDelimiter = padAlignChar && splitChar !== "\t";
  const separator = shouldPadDelimiter ? ` ${splitChar} ` : splitChar;
  const outputLines = splitRows.map((cells) => {
    const row = cells
      .map((cell, i) =>
        i < cells.length - 1 ? `${cell.text}${" ".repeat(Math.max(0, maxColumnLengths[i] - cell.width))}` : cell.text,
      )
      .join(separator);
    return shouldPadDelimiter && splitChar !== " " ? row.replace(/ +$/, "") : row;
  });

  return joinLines(outputLines);
}

export function joinEveryNLines(input: string, lineCount: number | null, joinString: string): string {
  const lines = splitLinesPreserveEmpty(input);
  if (lineCount === null || Number.isNaN(lineCount) || lineCount < 2) {
    return lines.join(joinString);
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
