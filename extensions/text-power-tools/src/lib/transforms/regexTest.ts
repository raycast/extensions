export interface RegexMatchItem {
  index: number;
  match: string;
  start: number;
  end: number;
  line: number;
  column: number;
  groups: string[];
  namedGroups: Record<string, string>;
}

export interface RegexTestResult {
  matches: RegexMatchItem[];
  error?: string;
  truncated?: boolean;
}

function computeLineOffsets(input: string): number[] {
  const offsets: number[] = [0];
  for (let i = 0; i < input.length; i++) {
    if (input[i] === "\n") {
      offsets.push(i + 1);
    }
  }
  return offsets;
}

function offsetToLineCol(offsets: readonly number[], index: number): { line: number; column: number } {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid] <= index) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const lineIdx = Math.max(0, hi);
  return { line: lineIdx + 1, column: index - offsets[lineIdx] + 1 };
}

function sanitizeFlags(flags: string): string {
  const allowed = new Set(["g", "i", "m", "s", "u", "v"]);
  const picked = new Set<string>();
  for (const ch of flags) {
    if (allowed.has(ch)) {
      picked.add(ch);
    }
  }
  return Array.from(picked).join("");
}

function advanceZeroLengthIndex(regex: RegExp, input: string): boolean {
  if (regex.lastIndex >= input.length) {
    return false;
  }
  const isUnicode = regex.unicode || (regex as RegExp & { unicodeSets?: boolean }).unicodeSets === true;
  if (isUnicode) {
    const codePoint = input.codePointAt(regex.lastIndex);
    regex.lastIndex += codePoint !== undefined && codePoint > 0xffff ? 2 : 1;
  } else {
    regex.lastIndex += 1;
  }
  return true;
}

function unescapeReplacement(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "\\" && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === "n") {
        out += "\n";
        i += 1;
        continue;
      }
      if (next === "r") {
        out += "\r";
        i += 1;
        continue;
      }
      if (next === "t") {
        out += "\t";
        i += 1;
        continue;
      }
      if (next === "\\") {
        out += "\\";
        i += 1;
        continue;
      }
    }
    out += raw[i];
  }
  return out;
}

export function evaluateRegex(input: string, pattern: string, flags = "gm", maxMatches = 500): RegexTestResult {
  if (!pattern) {
    return { matches: [] };
  }

  const normalizedFlags = sanitizeFlags(flags);
  let regex: RegExp;
  try {
    regex = new RegExp(pattern, normalizedFlags);
  } catch (err) {
    return {
      matches: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const offsets = computeLineOffsets(input);
  const matches: RegexMatchItem[] = [];
  const isGlobal = regex.global;
  let truncated = false;

  while (true) {
    const execResult = regex.exec(input);
    if (!execResult) {
      break;
    }

    if (matches.length >= maxMatches) {
      truncated = true;
      break;
    }

    const start = execResult.index;
    const matchText = execResult[0];
    const { line, column } = offsetToLineCol(offsets, start);
    const groups = execResult.slice(1).map((g) => g ?? "");
    const namedGroups: Record<string, string> = {};
    if (execResult.groups) {
      for (const [k, v] of Object.entries(execResult.groups)) {
        namedGroups[k] = v ?? "";
      }
    }

    matches.push({
      index: matches.length + 1,
      match: matchText,
      start,
      end: start + matchText.length,
      line,
      column,
      groups,
      namedGroups,
    });

    if (!isGlobal) {
      break;
    }

    if (matchText.length === 0 && !advanceZeroLengthIndex(regex, input)) {
      break;
    }
  }

  return { matches, truncated };
}

export interface RegexTestCase {
  input: string;
  expectedCount?: number;
}

export interface RegexTestCaseResult {
  input: string;
  expectedCount?: number;
  actualCount: number;
  matches: RegexMatchItem[];
  passed: boolean;
  error?: string;
}

export function evaluateRegexTestCases(
  pattern: string,
  flags: string,
  cases: Array<{ input: string; expectedCount?: number }>,
): RegexTestCaseResult[] {
  return cases.map((testCase) => {
    const res = evaluateRegex(testCase.input, pattern, flags);
    if (res.error) {
      return {
        input: testCase.input,
        expectedCount: testCase.expectedCount,
        actualCount: 0,
        matches: [],
        passed: false,
        error: res.error,
      };
    }
    const actualCount = res.matches.length;
    const passed = testCase.expectedCount === undefined ? true : actualCount === testCase.expectedCount;
    return {
      input: testCase.input,
      expectedCount: testCase.expectedCount,
      actualCount,
      matches: res.matches,
      passed,
    };
  });
}

export function applyRegexReplacement(
  input: string,
  pattern: string,
  flags: string,
  replacement: string,
): { output: string; count: number } {
  if (!pattern) {
    throw new Error("Regex pattern is required.");
  }

  const normalizedFlags = sanitizeFlags(flags);
  let regex: RegExp;
  try {
    regex = new RegExp(pattern, normalizedFlags);
  } catch (err) {
    throw new Error(`Invalid regular expression: ${err instanceof Error ? err.message : String(err)}`);
  }

  const unescaped = unescapeReplacement(replacement);
  let count = 0;

  if (!regex.global) {
    const match = regex.exec(input);
    if (!match) {
      return { output: input, count: 0 };
    }
    count = 1;
    const output = input.replace(regex, unescaped);
    return { output, count };
  }

  // Count matches without infinite loop on zero-length matches
  const countRegex = new RegExp(pattern, normalizedFlags);
  let execResult: RegExpExecArray | null;
  while ((execResult = countRegex.exec(input)) !== null) {
    count += 1;
    if (execResult[0].length === 0 && !advanceZeroLengthIndex(countRegex, input)) {
      break;
    }
  }

  const output = input.replace(regex, unescaped);
  return { output, count };
}
