import { parseIntParam } from "../../params";
import { countGraphemes } from "../../text";
import { joinLines, splitLinesPreserveEmpty } from "../../types";

export type JoinLinesMode = "withSeparator" | "everyNthLine" | "forMinLength" | "withinParagraphs";

function parsePositiveIntValue(raw: string | undefined, label: string): number {
  const trimmed = raw?.trim() ?? "";
  if (trimmed === "") {
    throw new Error(`${label} must be a positive integer.`);
  }
  const value = parseIntParam(trimmed, 0, label);
  if (value < 1) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return value;
}

export function joinLinesTransform(
  input: string,
  mode: JoinLinesMode,
  separator = " ",
  countOrLength?: string,
): string {
  const lines = splitLinesPreserveEmpty(input);
  switch (mode) {
    case "withSeparator":
      return lines.join(separator);
    case "everyNthLine": {
      const n = parsePositiveIntValue(countOrLength, "Lines per group");
      if (n === 1) {
        return joinLines(lines);
      }
      const result: string[] = [];
      for (let i = 0; i < lines.length; i++) {
        if (i % n === 0) {
          result.push(lines[i]);
        } else {
          result[result.length - 1] += separator + lines[i];
        }
      }
      return joinLines(result);
    }
    case "forMinLength": {
      const minLength = parsePositiveIntValue(countOrLength, "Minimum length");
      if (input === "") {
        return "";
      }
      const result: string[] = [];
      let current = lines[0];
      for (let i = 1; i < lines.length; i++) {
        if (countGraphemes(current) < minLength) {
          current += separator + lines[i];
        } else {
          result.push(current);
          current = lines[i];
        }
      }
      result.push(current);
      return joinLines(result);
    }
    case "withinParagraphs": {
      if (input === "") {
        return "";
      }
      const result: string[] = [];
      let paragraph: string[] = [];
      for (const line of lines) {
        if (line.trim() === "") {
          if (paragraph.length > 0) {
            result.push(paragraph.join(separator));
            paragraph = [];
          }
          result.push(line);
        } else {
          paragraph.push(line);
        }
      }
      if (paragraph.length > 0) {
        result.push(paragraph.join(separator));
      }
      return joinLines(result);
    }
  }
}
