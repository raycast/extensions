import { ExecutionResult, joinLines, splitLinesPreserveEmpty } from "../../types";

export type IndentationMode = "tabsToSpaces" | "spacesToTabs" | "reindent" | "dedentCommon";

function measureVisualColumns(leading: string, tabWidth: number): number {
  let col = 0;
  for (const ch of leading) {
    if (ch === "\t") {
      col += tabWidth - (col % tabWidth);
    } else {
      col += 1;
    }
  }
  return col;
}

function stripLeadingColumns(line: string, colsToStrip: number, tabWidth: number): string {
  let col = 0;
  let i = 0;
  while (i < line.length && col < colsToStrip) {
    const ch = line[i];
    if (ch === " ") {
      col += 1;
      i += 1;
    } else if (ch === "\t") {
      const nextCol = col + (tabWidth - (col % tabWidth));
      if (nextCol > colsToStrip) {
        const leftoverSpaces = nextCol - colsToStrip;
        return `${" ".repeat(leftoverSpaces)}${line.slice(i + 1)}`;
      }
      col = nextCol;
      i += 1;
    } else {
      break;
    }
  }
  return line.slice(i);
}

export function convertIndentation(
  input: string,
  mode: IndentationMode,
  fromSize: number,
  toSize: number,
): ExecutionResult {
  if (!Number.isInteger(fromSize) || fromSize < 1 || fromSize > 64) {
    throw new Error("From Size must be an integer between 1 and 64.");
  }
  if (!Number.isInteger(toSize) || toSize < 1 || toSize > 64) {
    throw new Error("To Size must be an integer between 1 and 64.");
  }

  const lines = splitLinesPreserveEmpty(input);

  if (mode === "dedentCommon") {
    let minCols = Infinity;
    for (const line of lines) {
      if (line.trim().length === 0) {
        continue;
      }
      const match = /^([ \t]*)/.exec(line);
      const cols = measureVisualColumns(match ? match[1] : "", fromSize);
      if (cols < minCols) {
        minCols = cols;
      }
    }
    if (!Number.isFinite(minCols) || minCols === 0) {
      return { output: joinLines(lines) };
    }
    const dedented = lines.map((line) => {
      if (line.trim().length === 0) {
        return "";
      }
      return stripLeadingColumns(line, minCols, fromSize);
    });
    return { output: joinLines(dedented) };
  }

  const outputLines = lines.map((line) => {
    const match = /^([ \t]*)(.*)$/.exec(line);
    if (!match || match[1].length === 0) {
      return line;
    }
    const leading = match[1];
    const rest = match[2];

    if (mode === "tabsToSpaces") {
      const cols = measureVisualColumns(leading, toSize);
      return `${" ".repeat(cols)}${rest}`;
    }

    if (mode === "spacesToTabs") {
      const cols = measureVisualColumns(leading, fromSize);
      const tabs = Math.floor(cols / fromSize);
      const spaces = cols % fromSize;
      return `${"\t".repeat(tabs)}${" ".repeat(spaces)}${rest}`;
    }

    const cols = measureVisualColumns(leading, fromSize);
    const levels = Math.floor(cols / fromSize);
    const remainder = cols % fromSize;
    return `${" ".repeat(levels * toSize + remainder)}${rest}`;
  });

  return { output: joinLines(outputLines) };
}
