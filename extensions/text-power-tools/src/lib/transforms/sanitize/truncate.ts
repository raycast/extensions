import { segmentGraphemes } from "../../text";
import { joinLines, splitLinesPreserveEmpty } from "../../types";

export type TruncatePosition = "end" | "start" | "middle";
export type TruncateBoundary = "char" | "word";
export type TruncateLengthUnit = "chars" | "bytes";

function utf8ByteLength(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

function isWhitespaceGrapheme(grapheme: string): boolean {
  return /^\s+$/.test(grapheme);
}

function findWordEndBoundary(graphemes: readonly string[], limit: number): number {
  if (limit < graphemes.length && isWhitespaceGrapheme(graphemes[limit])) {
    let end = limit;
    while (end > 0 && isWhitespaceGrapheme(graphemes[end - 1])) {
      end -= 1;
    }
    return end;
  }
  let idx = limit;
  while (idx > 0 && !isWhitespaceGrapheme(graphemes[idx - 1])) {
    idx -= 1;
  }
  while (idx > 0 && isWhitespaceGrapheme(graphemes[idx - 1])) {
    idx -= 1;
  }
  return idx > 0 ? idx : limit;
}

function findWordStartBoundary(graphemes: readonly string[], startIndex: number): number {
  if (startIndex > 0 && isWhitespaceGrapheme(graphemes[startIndex - 1])) {
    let start = startIndex;
    while (start < graphemes.length && isWhitespaceGrapheme(graphemes[start])) {
      start += 1;
    }
    return start;
  }
  let idx = startIndex;
  while (idx < graphemes.length && !isWhitespaceGrapheme(graphemes[idx])) {
    idx += 1;
  }
  while (idx < graphemes.length && isWhitespaceGrapheme(graphemes[idx])) {
    idx += 1;
  }
  return idx < graphemes.length ? idx : startIndex;
}

function takeGraphemePrefixByBytes(
  graphemes: readonly string[],
  byteLengths: readonly number[],
  maxBytes: number,
): number {
  let total = 0;
  let count = 0;
  while (count < graphemes.length && total + byteLengths[count] <= maxBytes) {
    total += byteLengths[count];
    count += 1;
  }
  return count;
}

function takeGraphemeSuffixStartByBytes(
  graphemes: readonly string[],
  byteLengths: readonly number[],
  maxBytes: number,
): number {
  let total = 0;
  let start = graphemes.length;
  while (start > 0 && total + byteLengths[start - 1] <= maxBytes) {
    start -= 1;
    total += byteLengths[start];
  }
  return start;
}

function truncateLineByBytes(
  line: string,
  maxBytes: number,
  position: TruncatePosition,
  ellipsis: string,
  ellipsisGraphemes: readonly string[],
  ellipsisBytes: number,
  boundary: TruncateBoundary,
): string {
  if (utf8ByteLength(line) <= maxBytes) {
    return line;
  }
  const eByteLens = ellipsisGraphemes.map(utf8ByteLength);
  if (ellipsisBytes >= maxBytes) {
    const count = takeGraphemePrefixByBytes(ellipsisGraphemes, eByteLens, maxBytes);
    return ellipsisGraphemes.slice(0, count).join("");
  }

  const graphemes = segmentGraphemes(line);
  const gByteLens = graphemes.map(utf8ByteLength);
  const budget = maxBytes - ellipsisBytes;

  if (position === "start") {
    let startIdx = takeGraphemeSuffixStartByBytes(graphemes, gByteLens, budget);
    if (boundary === "word") {
      const candidate = findWordStartBoundary(graphemes, startIdx);
      if (candidate >= startIdx) {
        startIdx = candidate;
      }
    }
    return `${ellipsis}${graphemes.slice(startIdx).join("")}`;
  }

  if (position === "middle") {
    const headBudget = Math.ceil(budget / 2);
    const tailBudget = budget - headBudget;
    let headEnd = takeGraphemePrefixByBytes(graphemes, gByteLens, headBudget);
    if (boundary === "word") {
      const candidate = findWordEndBoundary(graphemes, headEnd);
      if (candidate <= headEnd) {
        headEnd = candidate;
      }
    }
    let tailStart = takeGraphemeSuffixStartByBytes(graphemes, gByteLens, tailBudget);
    if (tailStart < headEnd) {
      tailStart = headEnd;
    }
    if (boundary === "word" && tailStart < graphemes.length) {
      const candidate = findWordStartBoundary(graphemes, tailStart);
      if (candidate >= tailStart) {
        tailStart = candidate;
      }
    }
    return `${graphemes.slice(0, headEnd).join("")}${ellipsis}${graphemes.slice(tailStart).join("")}`;
  }

  let endIdx = takeGraphemePrefixByBytes(graphemes, gByteLens, budget);
  if (boundary === "word") {
    const candidate = findWordEndBoundary(graphemes, endIdx);
    if (candidate <= endIdx) {
      endIdx = candidate;
    }
  }
  return `${graphemes.slice(0, endIdx).join("")}${ellipsis}`;
}

export function truncateLines(
  input: string,
  maxLength: number,
  position: TruncatePosition,
  ellipsis = "...",
  boundary: TruncateBoundary = "char",
  lengthUnit: TruncateLengthUnit = "chars",
): string {
  if (!Number.isInteger(maxLength) || maxLength < 1) {
    throw new Error("Max length must be a positive integer.");
  }

  const ellipsisGraphemes = segmentGraphemes(ellipsis);

  if (lengthUnit === "bytes") {
    const ellipsisBytes = utf8ByteLength(ellipsis);
    return joinLines(
      splitLinesPreserveEmpty(input).map((line) =>
        truncateLineByBytes(line, maxLength, position, ellipsis, ellipsisGraphemes, ellipsisBytes, boundary),
      ),
    );
  }

  return joinLines(
    splitLinesPreserveEmpty(input).map((line) => {
      const graphemes = segmentGraphemes(line);
      if (graphemes.length <= maxLength) {
        return line;
      }
      if (ellipsisGraphemes.length >= maxLength) {
        return ellipsisGraphemes.slice(0, maxLength).join("");
      }
      const keep = maxLength - ellipsisGraphemes.length;
      if (position === "start") {
        const startIdx =
          boundary === "word" ? findWordStartBoundary(graphemes, graphemes.length - keep) : graphemes.length - keep;
        return `${ellipsis}${graphemes.slice(startIdx).join("")}`;
      }
      if (position === "middle") {
        const head = Math.ceil(keep / 2);
        const tail = keep - head;
        const headEnd = boundary === "word" ? findWordEndBoundary(graphemes, head) : head;
        const tailStart =
          tail > 0
            ? boundary === "word"
              ? findWordStartBoundary(graphemes, graphemes.length - tail)
              : graphemes.length - tail
            : graphemes.length;
        const tailStr = tailStart < graphemes.length ? graphemes.slice(tailStart).join("") : "";
        return `${graphemes.slice(0, headEnd).join("")}${ellipsis}${tailStr}`;
      }
      const endIdx = boundary === "word" ? findWordEndBoundary(graphemes, keep) : keep;
      return `${graphemes.slice(0, endIdx).join("")}${ellipsis}`;
    }),
  );
}
