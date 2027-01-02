import { ExecutionResult } from "../../types";

export type LineEndingTarget = "lf" | "crlf" | "cr";
export type TrailingNewlineMode = "preserve" | "ensure" | "strip";

function eolLabel(eol: string): string {
  return eol === "\r\n" ? "CRLF" : eol === "\r" ? "CR" : "LF";
}

export function convertLineEndings(
  input: string,
  target: LineEndingTarget,
  trailingNewline: TrailingNewlineMode = "preserve",
): ExecutionResult {
  const eol = target === "crlf" ? "\r\n" : target === "cr" ? "\r" : "\n";
  const label = target.toUpperCase();
  let converted = 0;
  let lfCount = 0;
  let crlfCount = 0;
  let crCount = 0;
  let lineNumber = 1;
  let firstStyle: string | null = null;
  let firstInconsistentLine: number | null = null;
  let firstInconsistentStyle: string | null = null;

  const normalized = input.replace(/\r\n|\r|\n/g, (match) => {
    if (match === "\r\n") {
      crlfCount += 1;
    } else if (match === "\r") {
      crCount += 1;
    } else {
      lfCount += 1;
    }
    if (firstStyle === null) {
      firstStyle = match;
    } else if (firstInconsistentLine === null && match !== firstStyle) {
      firstInconsistentLine = lineNumber;
      firstInconsistentStyle = match;
    }
    if (match !== eol) {
      converted++;
    }
    lineNumber += 1;
    return "\n";
  });

  let output = target === "lf" ? normalized : normalized.replace(/\n/g, eol);

  if (trailingNewline === "ensure" && output.length > 0 && !output.endsWith(eol)) {
    output += eol;
  } else if (trailingNewline === "strip") {
    while (output.endsWith(eol)) {
      output = output.slice(0, -eol.length);
    }
  }

  const counts = `Line endings before conversion: LF=${lfCount}, CRLF=${crlfCount}, CR=${crCount}`;
  let report: string;
  if (firstStyle === null) {
    report = `${counts} (no line breaks).`;
  } else if (firstInconsistentLine !== null && firstInconsistentStyle !== null) {
    report = `${counts}\nMixed line endings detected: first inconsistent ending on line ${firstInconsistentLine} (${eolLabel(firstInconsistentStyle)}, expected ${eolLabel(firstStyle)}).`;
  } else {
    report = `${counts}\nConsistent line endings (${eolLabel(firstStyle)}).`;
  }

  const message =
    converted === 0
      ? `No line endings needed conversion (already ${label}).`
      : `Converted ${converted} line ending${converted === 1 ? "" : "s"} to ${label}.`;

  return { output, message, report };
}
