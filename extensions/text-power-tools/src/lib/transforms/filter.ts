import { ExecutionResult, TransformSettings, joinLines, splitLinesPreserveEmpty } from "../types";

export type FilterType = "include" | "exclude";
export type FilterSourceType = "string" | "regex";
export type FilterTarget = "replace" | "copy" | "cut";
export type FilterMatchLogic = "all" | "any";

function buildLineMatcher(
  pattern: string,
  sourceType: FilterSourceType,
  caseSensitive: boolean,
): (line: string) => boolean {
  if (sourceType === "regex") {
    let regexObject: RegExp;
    try {
      regexObject = new RegExp(pattern, caseSensitive ? undefined : "i");
    } catch (err) {
      throw new Error(`Invalid regular expression: ${err instanceof Error ? err.message : String(err)}`);
    }
    return (line) => regexObject.test(line);
  }

  const normalized = caseSensitive ? pattern : pattern.toLocaleLowerCase();
  return (line) => {
    const hay = caseSensitive ? line : line.toLocaleLowerCase();
    return hay.includes(normalized);
  };
}

export function filterLines(
  input: string,
  filter: string,
  options: {
    filterType: FilterType;
    sourceType: FilterSourceType;
    target: FilterTarget;
    settings: TransformSettings;
    contextBefore?: number;
    contextAfter?: number;
    blockStart?: string;
    blockEnd?: string;
    extraPatterns?: string[];
    matchLogic?: FilterMatchLogic;
  },
): ExecutionResult {
  const blockStart = options.blockStart ?? "";
  const blockEnd = options.blockEnd ?? "";
  const hasBlockStart = blockStart.length > 0;
  const hasBlockEnd = blockEnd.length > 0;

  if (hasBlockStart !== hasBlockEnd) {
    throw new Error("Both block start and block end markers are required for block exclusion.");
  }

  const useBlockExclude = options.filterType === "exclude" && hasBlockStart && hasBlockEnd;
  if (!filter && !useBlockExclude) {
    throw new Error("Filter text cannot be empty.");
  }

  const contextBefore = options.contextBefore ?? 0;
  const contextAfter = options.contextAfter ?? 0;
  if (!Number.isInteger(contextBefore) || contextBefore < 0) {
    throw new Error("Context before must be a non-negative integer.");
  }
  if (!Number.isInteger(contextAfter) || contextAfter < 0) {
    throw new Error("Context after must be a non-negative integer.");
  }

  const caseSensitive = options.settings.caseSensitiveFiltering;
  const extraPatterns = (options.extraPatterns ?? []).filter((p) => p.length > 0);
  const matchLogic: FilterMatchLogic = options.matchLogic === "any" ? "any" : "all";
  let matchesFilter: (line: string) => boolean;
  if (filter) {
    const primaryMatcher = buildLineMatcher(filter, options.sourceType, caseSensitive);
    if (extraPatterns.length > 0 && options.filterType === "include") {
      const matchers = [
        primaryMatcher,
        ...extraPatterns.map((p) => buildLineMatcher(p, options.sourceType, caseSensitive)),
      ];
      matchesFilter =
        matchLogic === "any" ? (line) => matchers.some((m) => m(line)) : (line) => matchers.every((m) => m(line));
    } else {
      matchesFilter = primaryMatcher;
    }
  } else {
    matchesFilter = () => false;
  }
  const lines = splitLinesPreserveEmpty(input);
  const selected = new Array<boolean>(lines.length).fill(false);

  if (options.filterType === "include") {
    for (let i = 0; i < lines.length; i += 1) {
      if (matchesFilter(lines[i])) {
        const start = Math.max(0, i - contextBefore);
        const end = Math.min(lines.length - 1, i + contextAfter);
        for (let j = start; j <= end; j += 1) {
          selected[j] = true;
        }
      }
    }
  } else if (useBlockExclude) {
    const matchesBlockStart = buildLineMatcher(blockStart, options.sourceType, caseSensitive);
    const matchesBlockEnd = buildLineMatcher(blockEnd, options.sourceType, caseSensitive);
    const sameMarker = blockStart === blockEnd;
    let inBlock = false;

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!inBlock) {
        if (matchesBlockStart(line)) {
          inBlock = sameMarker || !matchesBlockEnd(line);
          selected[i] = false;
          continue;
        }
        selected[i] = !matchesFilter(line);
      } else {
        selected[i] = false;
        if (matchesBlockEnd(line)) {
          inBlock = false;
        }
      }
    }
  } else {
    for (let i = 0; i < lines.length; i += 1) {
      selected[i] = !matchesFilter(lines[i]);
    }
  }

  const matchedLines: string[] = [];
  const unmatchedLines: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (selected[i]) {
      matchedLines.push(lines[i]);
    } else {
      unmatchedLines.push(lines[i]);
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
