import { countGraphemes } from "../../text";
import { joinLines, splitLinesPreserveEmpty } from "../../types";
import { parseCsvRows } from "../csv";

export type TablePaddingMode = "padded" | "compact" | "markdown";
export type TableColumnAlignment = "none" | "left" | "center" | "right";
export type TableRaggedPolicy = "pad" | "error";

export interface FormatTableOptions {
  transpose?: boolean;
  raggedPolicy?: TableRaggedPolicy;
}

function parseCsvForTable(input: string): string[][] {
  try {
    return parseCsvRows(input).map((row) => row.fields.map((field) => field.replace(/\r?\n|\r/g, " ").trim()));
  } catch (err) {
    if (err instanceof Error && /unclosed quoted field/i.test(err.message)) {
      throw new Error("Unclosed quoted field in CSV input.");
    }
    throw err;
  }
}

function parseAlignments(raw: string | undefined): TableColumnAlignment[] {
  if (!raw || !raw.trim()) {
    return [];
  }
  return raw
    .split(/[,\s]+/)
    .filter(Boolean)
    .map((token): TableColumnAlignment => {
      const lower = token.toLowerCase();
      if (lower === "l" || lower === "left") {
        return "left";
      }
      if (lower === "r" || lower === "right") {
        return "right";
      }
      if (lower === "c" || lower === "center" || lower === "centre") {
        return "center";
      }
      return "none";
    });
}

function minMarkdownColWidth(alignment: TableColumnAlignment): number {
  if (alignment === "center") {
    return 5;
  }
  if (alignment === "left" || alignment === "right") {
    return 4;
  }
  return 3;
}

function formatMarkdownSeparator(width: number, alignment: TableColumnAlignment): string {
  switch (alignment) {
    case "left":
      return `:${"-".repeat(Math.max(3, width - 1))}`;
    case "right":
      return `${"-".repeat(Math.max(3, width - 1))}:`;
    case "center":
      return `:${"-".repeat(Math.max(3, width - 2))}:`;
    case "none":
      return "-".repeat(Math.max(3, width));
  }
}

function padMarkdownCell(text: string, width: number, targetWidth: number, alignment: TableColumnAlignment): string {
  const pad = Math.max(0, targetWidth - width);
  if (alignment === "right") {
    return `${" ".repeat(pad)}${text}`;
  }
  if (alignment === "center") {
    const leftPad = Math.floor(pad / 2);
    const rightPad = pad - leftPad;
    return `${" ".repeat(leftPad)}${text}${" ".repeat(rightPad)}`;
  }
  return `${text}${" ".repeat(pad)}`;
}

export function formatContentAsTable(
  input: string,
  splitChar: string,
  padAlignCharOrMode: boolean | TablePaddingMode,
  alignments?: string,
  options: FormatTableOptions = {},
): string {
  if (!splitChar) {
    throw new Error("Delimiter cannot be empty.");
  }
  const mode: TablePaddingMode =
    typeof padAlignCharOrMode === "string" ? padAlignCharOrMode : padAlignCharOrMode ? "padded" : "compact";
  const raggedPolicy: TableRaggedPolicy = options.raggedPolicy === "error" ? "error" : "pad";

  if (input === "") {
    return "";
  }

  let rawRows: string[][] =
    splitChar === ","
      ? parseCsvForTable(input)
      : splitLinesPreserveEmpty(input).map((line) => line.split(splitChar).map((val) => val.trim()));

  if (rawRows.length > 0) {
    const expectedCols = rawRows[0].length;
    if (raggedPolicy === "error") {
      for (let r = 1; r < rawRows.length; r++) {
        if (rawRows[r].length !== expectedCols) {
          throw new Error(
            `Ragged table row ${r + 1}: expected ${expectedCols} column${expectedCols === 1 ? "" : "s"}, got ${rawRows[r].length}.`,
          );
        }
      }
    }

    if (options.transpose) {
      const maxCols = Math.max(...rawRows.map((row) => row.length));
      const transposed: string[][] = [];
      for (let c = 0; c < maxCols; c++) {
        const colRow: string[] = [];
        for (let r = 0; r < rawRows.length; r++) {
          colRow.push(rawRows[r][c] ?? "");
        }
        transposed.push(colRow);
      }
      rawRows = transposed;
    }
  }

  const maxColumnLengths: number[] = [];
  const splitRows: Array<Array<{ text: string; width: number }>> = rawRows.map((cellsRaw) => {
    const cells = cellsRaw.map((raw) => {
      const text = mode === "markdown" ? raw.replace(/\|/g, "\\|") : raw;
      return { text, width: countGraphemes(text) };
    });
    for (let i = 0; i < cells.length; i++) {
      if (maxColumnLengths.length === i) {
        maxColumnLengths.push(cells[i].width);
      } else if (maxColumnLengths[i] < cells[i].width) {
        maxColumnLengths[i] = cells[i].width;
      }
    }
    return cells;
  });

  if (mode === "markdown") {
    const colAlignments = parseAlignments(alignments);
    const colWidths = maxColumnLengths.map((w, i) => Math.max(minMarkdownColWidth(colAlignments[i] ?? "none"), w));
    const numCols = colWidths.length;
    const formatMarkdownRow = (cells: Array<{ text: string; width: number }>): string => {
      const padded: string[] = [];
      for (let i = 0; i < numCols; i++) {
        const cell = cells[i] ?? { text: "", width: 0 };
        padded.push(padMarkdownCell(cell.text, cell.width, colWidths[i], colAlignments[i] ?? "none"));
      }
      return `| ${padded.join(" | ")} |`;
    };
    const separatorRow = `| ${colWidths.map((w, i) => formatMarkdownSeparator(w, colAlignments[i] ?? "none")).join(" | ")} |`;
    const outputLines = [formatMarkdownRow(splitRows[0]), separatorRow];
    for (let r = 1; r < splitRows.length; r++) {
      outputLines.push(formatMarkdownRow(splitRows[r]));
    }
    return joinLines(outputLines);
  }

  const shouldPadDelimiter = mode === "padded" && splitChar !== "\t";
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
