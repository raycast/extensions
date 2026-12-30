import { formatUnifiedDiff } from "../diff";
import { ExecutionResult } from "../types";

export type CompareMode =
  "unifiedDiff" | "intersection" | "diffFirstOnly" | "diffSecondOnly" | "symmetricDiff" | "union";

export interface CompareTextOptions {
  mode: CompareMode;
  swapSides?: boolean;
  ignoreWhitespace?: boolean;
  ignoreCase?: boolean;
  dedupe?: boolean;
}

const MAX_DIFF_CELLS = 2_000_000;

function splitCompareLines(text: string): string[] {
  if (text.length === 0) {
    return [];
  }
  return text.replace(/\r\n/g, "\n").split("\n");
}

function normalizeLineKey(line: string, ignoreWhitespace: boolean, ignoreCase: boolean): string {
  let key = line;
  if (ignoreWhitespace) {
    key = key.trim().replace(/\s+/g, " ");
  }
  if (ignoreCase) {
    key = key.toLocaleLowerCase();
  }
  return key;
}

function buildLargeInputWarning(countA: number, countB: number): string | undefined {
  const pairs = countA * countB;
  if (pairs <= MAX_DIFF_CELLS) {
    return undefined;
  }
  const formattedA = countA.toLocaleString("en-US");
  const formattedB = countB.toLocaleString("en-US");
  return `Large input (${formattedA} × ${formattedB} line pairs exceeds 2,000,000): summary computed via linear-time set comparison.`;
}

function buildApproximateDiffWarning(countA: number, countB: number): string {
  const formattedA = countA.toLocaleString("en-US");
  const formattedB = countB.toLocaleString("en-US");
  return `Large input (${formattedA} × ${formattedB} line pairs; middle section exceeds 2,000,000): showing approximate summary diff instead of full LCS.`;
}

function collectFiltered(
  source: readonly string[],
  predicate: (key: string) => boolean,
  dedupe: boolean,
  seen: Set<string>,
  keyOf: (line: string) => string,
): string[] {
  const out: string[] = [];
  for (const line of source) {
    const key = keyOf(line);
    if (!predicate(key)) {
      continue;
    }
    if (dedupe) {
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
    }
    out.push(line);
  }
  return out;
}

export function compareText(firstInput: string, secondInput: string, options: CompareTextOptions): ExecutionResult {
  const ignoreWhitespace = options.ignoreWhitespace ?? false;
  const ignoreCase = options.ignoreCase ?? false;
  const dedupe = options.dedupe ?? true;

  const rawA = options.swapSides ? secondInput : firstInput;
  const rawB = options.swapSides ? firstInput : secondInput;

  const linesA = splitCompareLines(rawA);
  const linesB = splitCompareLines(rawB);

  const keyOf = (line: string) => normalizeLineKey(line, ignoreWhitespace, ignoreCase);

  if (options.mode === "unifiedDiff") {
    const normA = ignoreWhitespace || ignoreCase ? linesA.map(keyOf).join("\n") : rawA.replace(/\r\n/g, "\n");
    const normB = ignoreWhitespace || ignoreCase ? linesB.map(keyOf).join("\n") : rawB.replace(/\r\n/g, "\n");
    const diff = formatUnifiedDiff(normA, normB);

    if (!diff.changed) {
      return { output: "No changes", message: "No changes — inputs are identical", approximateDiff: diff.approximate };
    }

    const warning = diff.approximate ? buildApproximateDiffWarning(linesA.length, linesB.length) : undefined;
    const message = `+${diff.added} / -${diff.removed} line(s)`;
    return warning
      ? { output: diff.diff, message, warning, approximateDiff: diff.approximate }
      : { output: diff.diff, message, approximateDiff: diff.approximate };
  }

  const warning = buildLargeInputWarning(linesA.length, linesB.length);

  const setA = new Set(linesA.map(keyOf));
  const setB = new Set(linesB.map(keyOf));
  const seen = new Set<string>();
  let resultLines: string[];
  let label: string;

  switch (options.mode) {
    case "intersection":
      resultLines = collectFiltered(linesA, (key) => setB.has(key), dedupe, seen, keyOf);
      label = "in both";
      break;
    case "diffFirstOnly":
      resultLines = collectFiltered(linesA, (key) => !setB.has(key), dedupe, seen, keyOf);
      label = "only in first";
      break;
    case "diffSecondOnly":
      resultLines = collectFiltered(linesB, (key) => !setA.has(key), dedupe, seen, keyOf);
      label = "only in second";
      break;
    case "symmetricDiff":
      resultLines = [
        ...collectFiltered(linesA, (key) => !setB.has(key), dedupe, seen, keyOf),
        ...collectFiltered(linesB, (key) => !setA.has(key), dedupe, seen, keyOf),
      ];
      label = "unique to either side";
      break;
    case "union":
      resultLines = [
        ...collectFiltered(linesA, () => true, dedupe, seen, keyOf),
        ...collectFiltered(linesB, () => true, dedupe, seen, keyOf),
      ];
      label = "in union";
      break;
  }

  const message = `${resultLines.length} line(s) ${label}`;
  const output = resultLines.join("\n");
  return warning ? { output, message, warning } : { output, message };
}
