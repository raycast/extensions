import { ExecutionResult, TransformSettings, joinLines, splitLinesPreserveEmpty } from "../types";

export type FilterType = "include" | "exclude";
export type FilterSourceType = "string" | "regex";
export type FilterTarget = "replace" | "copy" | "cut";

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
  let matchesLine: (line: string) => boolean;
  if (options.sourceType === "regex") {
    let regexObject: RegExp;
    try {
      regexObject = new RegExp(filter, caseSensitive ? undefined : "i");
    } catch (err) {
      throw new Error(`Invalid regular expression: ${err instanceof Error ? err.message : String(err)}`);
    }
    matchesLine = (line) => regexObject.test(line);
  } else {
    const normalizedFilter = caseSensitive ? filter : filter.toLocaleLowerCase();
    matchesLine = (line) => {
      const hay = caseSensitive ? line : line.toLocaleLowerCase();
      return hay.includes(normalizedFilter);
    };
  }

  const lines = splitLinesPreserveEmpty(input);
  const matchedLines: string[] = [];
  const unmatchedLines: string[] = [];

  for (const line of lines) {
    let matched = matchesLine(line);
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
      copyOnly: true,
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
    message: `${matchedLines.length} of ${lines.length} line(s) matched`,
  };
}

function applyMatchReplacement(match: RegExpExecArray, template: string): string {
  return template.replace(
    /\$([$&`']|<([^>]+)>|(\d\d?))/g,
    (token, expr: string, groupName?: string, digits?: string) => {
      if (expr === "$") {
        return "$";
      }
      if (expr === "&") {
        return match[0];
      }
      if (expr === "`") {
        return match.input.slice(0, match.index);
      }
      if (expr === "'") {
        return match.input.slice(match.index + match[0].length);
      }
      if (groupName !== undefined) {
        if (match.groups === undefined) {
          return token;
        }
        return match.groups[groupName] ?? "";
      }
      if (digits !== undefined) {
        const num = Number.parseInt(digits, 10);
        if (num >= 1 && num < match.length) {
          return match[num] ?? "";
        }
        if (digits.length === 2) {
          const first = Number.parseInt(digits[0], 10);
          if (first >= 1 && first < match.length) {
            return `${match[first] ?? ""}${digits[1]}`;
          }
        }
        return token;
      }
      return token;
    },
  );
}

export function extractInformation(
  input: string,
  filter: string,
  replacement: string,
  settings: TransformSettings,
): ExecutionResult {
  if (!filter) {
    throw new Error("Filter regular expression cannot be empty.");
  }
  if (!replacement) {
    throw new Error("Replacement rule cannot be empty.");
  }

  let regexObject: RegExp;
  try {
    regexObject = new RegExp(filter, settings.caseSensitiveFiltering ? undefined : "i");
  } catch (err) {
    throw new Error(`Invalid regular expression: ${err instanceof Error ? err.message : String(err)}`);
  }

  const resolvedReplacement = replacement.replace(/\\(\\|n)/g, (_m, ch: string) => (ch === "n" ? "\n" : "\\"));
  const lines = splitLinesPreserveEmpty(input);
  const results: string[] = [];

  for (const line of lines) {
    const match = regexObject.exec(line);
    if (match) {
      results.push(applyMatchReplacement(match, resolvedReplacement));
    }
  }

  return {
    output: joinLines(results),
    message: `Extracted ${results.length} item(s)`,
  };
}

export function countOccurrences(input: string, options: { onlyAdjacent: boolean }): ExecutionResult {
  if (input === "") {
    return {
      output: "",
      message: "0 unique entry(ies)",
    };
  }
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
    message: `${finalCounts.length} unique entry(ies)`,
  };
}
