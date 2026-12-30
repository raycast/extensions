import { joinLines, splitLinesPreserveEmpty } from "../types";

export { affixLines, type AffixVariablesMode } from "./format/affix";
export { alignToSeparator } from "./format/align";
export {
  measureDisplayWidth,
  padEqualizeLines,
  padLines,
  type PadEqualizeMode,
  type WidthMetric,
} from "./format/padEqualize";
export { toggleQuotesBrackets, type ToggleQuotesBracketsMode } from "./format/quotesBrackets";
export { formatContentAsTable, type TableColumnAlignment, type TablePaddingMode } from "./format/table";
export { trimLines } from "./sanitize/trim";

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
