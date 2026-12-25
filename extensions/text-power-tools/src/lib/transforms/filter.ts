import { ExecutionResult, TransformSettings, joinLines, splitLinesPreserveEmpty } from "../types";

export type FilterType = "include" | "exclude";
export type FilterSourceType = "string" | "regex" | "selection";
export type FilterTarget = "replace" | "detail" | "copy" | "cut";

export function filterLines(
  input: string,
  filter: string,
  options: {
    filterType: FilterType;
    sourceType: FilterSourceType;
    target: FilterTarget;
    settings: TransformSettings;
  },
): ExecutionResult {
  if (!filter) {
    throw new Error("Filter text cannot be empty.");
  }

  const caseSensitive = options.settings.caseSensitiveFiltering;
  const normalizedFilter = caseSensitive ? filter : filter.toLocaleLowerCase();

  let regexObject: RegExp | null = null;
  if (options.sourceType === "regex") {
    try {
      regexObject = new RegExp(filter, caseSensitive ? undefined : "i");
    } catch (err) {
      throw new Error(`Invalid regular expression: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const lines = splitLinesPreserveEmpty(input);
  const matchedLines: string[] = [];
  const unmatchedLines: string[] = [];

  for (const line of lines) {
    let matched: boolean;
    if (options.sourceType === "string" || options.sourceType === "selection") {
      const hay = caseSensitive ? line : line.toLocaleLowerCase();
      matched = hay.includes(normalizedFilter);
    } else {
      matched = regexObject!.test(line);
    }

    if (options.filterType === "exclude") {
      matched = !matched;
    }

    if (matched) {
      matchedLines.push(line);
    } else {
      unmatchedLines.push(line);
    }
  }

  const matchedText = joinLines(matchedLines);
  const unmatchedText = joinLines(unmatchedLines);

  if (options.target === "copy") {
    return {
      output: matchedText,
      clipboardText: matchedText,
      message: `Copied ${matchedLines.length} matching line(s) to clipboard`,
    };
  }

  if (options.target === "cut") {
    return {
      output: unmatchedText,
      clipboardText: matchedText,
      message: `Cut ${matchedLines.length} matching line(s) to clipboard`,
    };
  }

  return {
    output: matchedText,
    openInDetail: options.target === "detail",
    message: `${matchedLines.length} of ${lines.length} line(s) matched`,
  };
}

export function extractInformation(
  input: string,
  filter: string,
  replacement: string,
  settings: TransformSettings,
  openInDetail: boolean,
): ExecutionResult {
  if (!filter) {
    throw new Error("Filter regular expression cannot be empty.");
  }
  if (!replacement) {
    throw new Error("Replacement rule cannot be empty.");
  }

  let regexObject: RegExp;
  try {
    regexObject = new RegExp(`^.*?${filter}.*?$`, settings.caseSensitiveFiltering ? undefined : "i");
  } catch (err) {
    throw new Error(`Invalid regular expression: ${err instanceof Error ? err.message : String(err)}`);
  }

  const resolvedReplacement = replacement.replace(/\\n/g, "\n");
  const lines = splitLinesPreserveEmpty(input);
  const results: string[] = [];

  for (const line of lines) {
    if (regexObject.test(line)) {
      results.push(line.replace(regexObject, resolvedReplacement));
    }
  }

  return {
    output: joinLines(results),
    openInDetail,
    message: `Extracted ${results.length} item(s)`,
  };
}

export function countOccurrences(
  input: string,
  options: { onlyAdjacent: boolean; openInDetail: boolean },
): ExecutionResult {
  const lines = splitLinesPreserveEmpty(input);
  const finalCounts: Array<{ content: string; count: number }> = [];
  const currentCounter = new Map<string, number>();
  let lastLine: string | null = null;

  const flush = () => {
    if (currentCounter.size === 0) {
      return;
    }
    const sorted = Array.from(currentCounter.entries())
      .map(([content, count]) => ({ content, count }))
      .sort((a, b) => b.count - a.count);
    finalCounts.push(...sorted);
    currentCounter.clear();
  };

  for (const line of lines) {
    if (options.onlyAdjacent && lastLine !== line) {
      flush();
    }
    currentCounter.set(line, (currentCounter.get(line) ?? 0) + 1);
    lastLine = line;
  }
  flush();

  const maxNumberLength = finalCounts.reduce((max, item) => {
    const len = item.count.toFixed().length;
    return len > max ? len : max;
  }, 0);

  const outputLines = finalCounts.map(
    (item) => `${item.count.toFixed().padStart(maxNumberLength, " ")}\t${item.content}`,
  );

  return {
    output: joinLines(outputLines),
    openInDetail: options.openInDetail,
    message: `${finalCounts.length} unique entry(ies)`,
  };
}
