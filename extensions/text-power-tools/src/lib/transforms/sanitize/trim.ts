import { joinLines, splitLinesPreserveEmpty } from "../../types";

export interface TrimLineOptions {
  maxStart?: number;
  maxEnd?: number;
}

function validateMaxLimit(value: number | undefined, label: string): number {
  if (value === undefined) {
    return 0;
  }
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer.`);
  }
  return value;
}

function trimLineWithLimits(
  line: string,
  direction: "start" | "end" | "both",
  shouldTrim: (ch: string) => boolean,
  maxStart: number,
  maxEnd: number,
): string {
  const chars = Array.from(line);
  let start = 0;
  let end = chars.length;

  if (direction === "start" || direction === "both") {
    let removed = 0;
    while (start < end && shouldTrim(chars[start]) && (maxStart === 0 || removed < maxStart)) {
      start += 1;
      removed += 1;
    }
  }
  if (direction === "end" || direction === "both") {
    let removed = 0;
    while (end > start && shouldTrim(chars[end - 1]) && (maxEnd === 0 || removed < maxEnd)) {
      end -= 1;
      removed += 1;
    }
  }

  return chars.slice(start, end).join("");
}

export function trimLines(
  input: string,
  direction: "start" | "end" | "both",
  chars?: string,
  options: TrimLineOptions = {},
): string {
  const maxStart = validateMaxLimit(options.maxStart, "Max start chars");
  const maxEnd = validateMaxLimit(options.maxEnd, "Max end chars");

  if (chars && chars.length > 0) {
    const charSet = new Set(Array.from(chars));
    return joinLines(
      splitLinesPreserveEmpty(input).map((line) =>
        trimLineWithLimits(line, direction, (ch) => charSet.has(ch), maxStart, maxEnd),
      ),
    );
  }

  if (maxStart > 0 || maxEnd > 0) {
    return joinLines(
      splitLinesPreserveEmpty(input).map((line) =>
        trimLineWithLimits(line, direction, (ch) => /\s/.test(ch), maxStart, maxEnd),
      ),
    );
  }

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
