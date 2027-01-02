import { joinLines, splitLinesPreserveEmpty } from "../../types";

export type CleanWhitespaceMode =
  | "collapseSpaces"
  | "collapseAll"
  | "removeWhitespace"
  | "removeNewLines"
  | "trimAndRemoveNewLines"
  | "removeEmptyAll"
  | "removeEmptySurplus"
  | "removeBlankAll"
  | "removeBlankSurplus";

function withLineEndingPreserved(input: string, fn: (normalized: string) => string): string {
  const eol = input.includes("\r\n") ? "\r\n" : "\n";
  let text = input.replace(/\r\n/g, "\n");
  const hadTrailingNewline = text.endsWith("\n");
  if (hadTrailingNewline) {
    text = text.slice(0, -1);
  }
  const out = fn(text);
  let restored = eol === "\r\n" ? out.replace(/\n/g, eol) : out;
  if (hadTrailingNewline && restored !== "") {
    restored += eol;
  }
  return restored;
}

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

export function removeEmptyOrBlankLines(
  input: string,
  options: { type: "empty" | "blank"; onlySurplus: boolean; maxBlankLines?: number },
): string {
  if (options.maxBlankLines !== undefined && (!Number.isInteger(options.maxBlankLines) || options.maxBlankLines < 0)) {
    throw new Error("Max blank lines must be a non-negative integer.");
  }

  // maxBlankLines is the maximum number of consecutive blank lines kept (default: 1).
  const keepCount = !options.onlySurplus ? 0 : (options.maxBlankLines ?? 1);

  const result: string[] = [];
  let blankRun = 0;

  for (const line of splitLinesPreserveEmpty(input)) {
    const shouldRemove = options.type === "blank" ? !line || /^\s+$/.test(line) : !line;
    if (shouldRemove) {
      blankRun += 1;
      if (blankRun <= keepCount) {
        result.push(line);
      }
    } else {
      blankRun = 0;
      result.push(line);
    }
  }

  return joinLines(result);
}

export interface CleanWhitespaceOptions {
  preserveMarkdown?: boolean;
}

interface MarkdownSegment {
  isCodeFence: boolean;
  lines: string[];
}

function splitMarkdownSegments(lines: readonly string[]): MarkdownSegment[] {
  const segments: MarkdownSegment[] = [];
  let current: MarkdownSegment | null = null;
  let activeFenceChar: "`" | "~" | null = null;
  let activeFenceLen = 0;

  const pushLine = (isCodeFence: boolean, line: string): void => {
    if (!current || current.isCodeFence !== isCodeFence) {
      current = { isCodeFence, lines: [] };
      segments.push(current);
    }
    current.lines.push(line);
  };

  for (const line of lines) {
    if (activeFenceChar === null) {
      const openMatch = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (openMatch) {
        const fence = openMatch[1];
        const info = openMatch[2];
        // CommonMark: backtick info strings cannot contain backticks
        if (fence[0] !== "`" || !info.includes("`")) {
          activeFenceChar = fence[0] as "`" | "~";
          activeFenceLen = fence.length;
          pushLine(true, line);
          continue;
        }
      }
      pushLine(false, line);
    } else {
      pushLine(true, line);
      const closeMatch = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
      if (closeMatch && closeMatch[1][0] === activeFenceChar && closeMatch[1].length >= activeFenceLen) {
        activeFenceChar = null;
        activeFenceLen = 0;
      }
    }
  }

  return segments;
}

function collapseLinePreserveHardBreak(line: string): string {
  const hardBreakMatch = /^(.*?)( {2,})$/.exec(line);
  if (hardBreakMatch && hardBreakMatch[1].trim() !== "") {
    return `${hardBreakMatch[1].replace(/\s+/g, " ")}${hardBreakMatch[2]}`;
  }
  return line.replace(/\s+/g, " ");
}

function cleanMarkdownLines(lines: string[], mode: CleanWhitespaceMode, maxBlankLines?: number): string {
  if (maxBlankLines !== undefined && (!Number.isInteger(maxBlankLines) || maxBlankLines < 0)) {
    throw new Error("Max blank lines must be a non-negative integer.");
  }

  const segments = splitMarkdownSegments(lines);
  const outSegments: string[] = [];

  for (const seg of segments) {
    if (seg.isCodeFence) {
      outSegments.push(joinLines(seg.lines));
      continue;
    }

    const prose = joinLines(seg.lines);
    switch (mode) {
      case "collapseSpaces":
        outSegments.push(joinLines(seg.lines.map(collapseLinePreserveHardBreak)));
        break;
      case "removeEmptyAll":
        outSegments.push(removeEmptyOrBlankLines(prose, { type: "empty", onlySurplus: false }));
        break;
      case "removeEmptySurplus":
        outSegments.push(removeEmptyOrBlankLines(prose, { type: "empty", onlySurplus: true, maxBlankLines }));
        break;
      case "removeBlankAll":
        outSegments.push(removeEmptyOrBlankLines(prose, { type: "blank", onlySurplus: false }));
        break;
      case "removeBlankSurplus":
        outSegments.push(removeEmptyOrBlankLines(prose, { type: "blank", onlySurplus: true, maxBlankLines }));
        break;
      case "collapseAll":
      case "removeNewLines":
      case "trimAndRemoveNewLines":
      case "removeWhitespace": {
        const resultLines: string[] = [];
        let buffer = "";
        for (let i = 0; i < seg.lines.length; i++) {
          const line = seg.lines[i];
          const hasHardBreak = line.trim() !== "" && / {2,}$/.test(line);
          const cleaned =
            mode === "removeWhitespace"
              ? hasHardBreak
                ? `${line.trimEnd().replace(/\s+/g, "")}${/ {2,}$/.exec(line)![0]}`
                : line.replace(/\s+/g, "")
              : mode === "collapseAll"
                ? hasHardBreak
                  ? collapseLinePreserveHardBreak(line)
                  : line.replace(/\s+/g, " ")
                : mode === "trimAndRemoveNewLines"
                  ? hasHardBreak
                    ? `${line.trimStart().trimEnd()}${/ {2,}$/.exec(line)![0]}`
                    : line.trim()
                  : line;
          buffer += cleaned;
          if (hasHardBreak && i < seg.lines.length - 1) {
            resultLines.push(buffer);
            buffer = "";
          } else if (mode === "collapseAll" && i < seg.lines.length - 1 && buffer !== "") {
            buffer += " ";
          }
        }
        if (buffer !== "" || resultLines.length === 0) {
          resultLines.push(buffer);
        }
        outSegments.push(joinLines(resultLines));
        break;
      }
    }
  }

  return outSegments.filter((s, idx) => s !== "" || segments[idx].isCodeFence).join("\n");
}

export function cleanWhitespace(
  input: string,
  mode: CleanWhitespaceMode,
  maxBlankLines?: number,
  options: CleanWhitespaceOptions = {},
): string {
  if (options.preserveMarkdown) {
    return withLineEndingPreserved(input, (t) => cleanMarkdownLines(splitLinesPreserveEmpty(t), mode, maxBlankLines));
  }

  switch (mode) {
    case "removeWhitespace":
      return input.replace(/\s+/g, "");
    case "removeNewLines":
      return removeNewLines(input, false);
    case "trimAndRemoveNewLines":
      return removeNewLines(input, true);
    case "collapseAll":
      return replaceNewLinesAndWhitespaceWithSingleSpace(input);
    case "removeEmptyAll":
      return withLineEndingPreserved(input, (t) => removeEmptyOrBlankLines(t, { type: "empty", onlySurplus: false }));
    case "removeEmptySurplus":
      return withLineEndingPreserved(input, (t) =>
        removeEmptyOrBlankLines(t, { type: "empty", onlySurplus: true, maxBlankLines }),
      );
    case "removeBlankAll":
      return withLineEndingPreserved(input, (t) => removeEmptyOrBlankLines(t, { type: "blank", onlySurplus: false }));
    case "removeBlankSurplus":
      return withLineEndingPreserved(input, (t) =>
        removeEmptyOrBlankLines(t, { type: "blank", onlySurplus: true, maxBlankLines }),
      );
    case "collapseSpaces":
      return withLineEndingPreserved(input, replaceWhitespaceWithSingleSpace);
  }
}
