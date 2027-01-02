import { ExecutionResult, joinLines, splitLinesPreserveEmpty } from "../types";

export type LinesToListMode =
  | "sqlSingle"
  | "sqlDouble"
  | "sqlNumbers"
  | "jsonArray"
  | "jsSingleArray"
  | "pythonList"
  | "commaList"
  | "markdownBullets"
  | "markdownChecklist"
  | "markdownNumbered";

function escapeSingleQuoted(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

const NUMERIC_REGEX = /^-?\d+(?:\.\d+)?$/;

function formatListChunk(items: string[], mode: LinesToListMode): { output: string; invalidCount: number } {
  switch (mode) {
    case "sqlSingle":
      return { output: `(${items.map((item) => `'${item.replace(/'/g, "''")}'`).join(", ")})`, invalidCount: 0 };
    case "sqlDouble":
      return { output: `(${items.map((item) => `"${item.replace(/"/g, '""')}"`).join(", ")})`, invalidCount: 0 };
    case "sqlNumbers": {
      const invalidCount = items.filter((item) => !NUMERIC_REGEX.test(item)).length;
      return {
        output: `(${items.map((item) => (NUMERIC_REGEX.test(item) ? item : `'${item.replace(/'/g, "''")}'`)).join(", ")})`,
        invalidCount,
      };
    }
    case "jsonArray":
      return { output: JSON.stringify(items), invalidCount: 0 };
    case "jsSingleArray":
    case "pythonList":
      return { output: `[${items.map((item) => `'${escapeSingleQuoted(item)}'`).join(", ")}]`, invalidCount: 0 };
    case "commaList":
      return { output: items.join(", "), invalidCount: 0 };
    case "markdownBullets":
      return { output: joinLines(items.map((item) => `- ${item}`)), invalidCount: 0 };
    case "markdownChecklist":
      return { output: joinLines(items.map((item) => `- [ ] ${item}`)), invalidCount: 0 };
    case "markdownNumbered":
      return { output: joinLines(items.map((item, idx) => `${idx + 1}. ${item}`)), invalidCount: 0 };
  }
}

export function convertLinesToList(
  input: string,
  mode: LinesToListMode,
  trimItems = true,
  skipEmpty = true,
  chunkSize = 0,
): ExecutionResult {
  if (!Number.isInteger(chunkSize) || chunkSize < 0) {
    throw new Error("Chunk size must be a non-negative integer.");
  }

  const rawLines = splitLinesPreserveEmpty(input);
  const items = rawLines
    .map((line) => (trimItems ? line.trim() : line))
    .filter((line) => (skipEmpty ? line.length > 0 : true));

  if (items.length === 0) {
    return { output: "", message: "0 items" };
  }

  if (chunkSize > 0 && items.length > chunkSize) {
    const chunks: string[] = [];
    let totalInvalid = 0;
    for (let i = 0; i < items.length; i += chunkSize) {
      const formatted = formatListChunk(items.slice(i, i + chunkSize), mode);
      chunks.push(formatted.output);
      totalInvalid += formatted.invalidCount;
    }
    return {
      output: chunks.join("\n\n"),
      message: `Formatted ${items.length} item${items.length === 1 ? "" : "s"} in ${chunks.length} groups`,
      warning:
        totalInvalid > 0
          ? `${totalInvalid} non-numeric item${totalInvalid === 1 ? "" : "s"} quoted/kept as-is`
          : undefined,
    };
  }

  const formatted = formatListChunk(items, mode);
  return {
    output: formatted.output,
    message: `Formatted ${items.length} item${items.length === 1 ? "" : "s"}`,
    warning:
      formatted.invalidCount > 0
        ? `${formatted.invalidCount} non-numeric item${formatted.invalidCount === 1 ? "" : "s"} quoted/kept as-is`
        : undefined,
  };
}
