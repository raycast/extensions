import { joinLines, splitLinesPreserveEmpty } from "../../types";

export type LineNumberScope = "all" | "perParagraph";

export interface InsertLineNumbersOptions {
  scope?: LineNumberScope;
  skipEmpty?: boolean;
  formatTemplate?: string;
}

const MAX_FORMAT_TEMPLATE_LENGTH = 128;

function formatNumberPrefix(prefix: string, formatTemplate: string | undefined): string {
  if (!formatTemplate) {
    return `${prefix} `;
  }
  if (formatTemplate.length > MAX_FORMAT_TEMPLATE_LENGTH) {
    throw new Error(`Format template cannot exceed ${MAX_FORMAT_TEMPLATE_LENGTH} characters.`);
  }
  if (formatTemplate.includes("{n}")) {
    return formatTemplate.replace(/\{n\}/g, () => prefix);
  }
  return `${prefix}${formatTemplate}`;
}

const LEADING_LINE_NUMBER_RE =
  /^[ \t]*(?:(?:\[\s*-?\d+\s*\]|\(\s*-?\d+\s*\))(?:[ \t]*[:.)\-–—])?(?:[ \t]+|$)|-?\d+(?:[.):](?:[ \t]+|$)|\t|[ \t]+[-–—][ \t]+|[ \t]+))/;

export function removeLineNumbers(input: string): string {
  return joinLines(splitLinesPreserveEmpty(input).map((line) => line.replace(LEADING_LINE_NUMBER_RE, "")));
}

export function insertLineNumbers(
  input: string,
  padWithZero: boolean,
  start = 1,
  step = 1,
  options: InsertLineNumbersOptions = {},
): string {
  if (!Number.isSafeInteger(start)) {
    throw new Error("Start must be a valid integer.");
  }
  if (!Number.isSafeInteger(step)) {
    throw new Error("Step must be a valid integer.");
  }
  const scope: LineNumberScope = options.scope ?? "all";
  const skipEmpty = options.skipEmpty ?? false;
  const lines = splitLinesPreserveEmpty(input);
  const numbers: Array<number | null> = [];
  let idx = 0;
  let inParagraph = false;

  for (const line of lines) {
    const empty = line.trim() === "";
    if (empty) {
      if (skipEmpty) {
        numbers.push(null);
        if (scope === "perParagraph" && inParagraph) {
          idx = 0;
          inParagraph = false;
        }
        continue;
      }
      numbers.push(start + idx * step);
      if (scope === "perParagraph" && inParagraph) {
        idx = 0;
        inParagraph = false;
      } else {
        idx++;
      }
      continue;
    }
    numbers.push(start + idx * step);
    idx++;
    inParagraph = true;
  }

  const maxAbsWidth = numbers.reduce<number>((max, n) => {
    if (n === null) {
      return max;
    }
    const len = Math.abs(n).toString().length;
    return len > max ? len : max;
  }, 1);

  return joinLines(
    lines.map((line, i) => {
      const num = numbers[i];
      if (num === null) {
        return line;
      }
      const prefix = padWithZero
        ? num < 0
          ? `-${Math.abs(num).toString().padStart(maxAbsWidth, "0")}`
          : num.toString().padStart(maxAbsWidth, "0")
        : num.toString();
      return `${formatNumberPrefix(prefix, options.formatTemplate)}${line}`;
    }),
  );
}
