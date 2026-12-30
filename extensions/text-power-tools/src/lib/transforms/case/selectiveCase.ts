import {
  Options,
  camelCase,
  constantCase,
  dotCase,
  kebabCase,
  pascalCase,
  pascalSnakeCase,
  snakeCase,
} from "change-case";
import { joinLines, splitLinesPreserveEmpty } from "../../types";
import { splitWords } from "./shared";

const CHANGE_CASE_OPTIONS: Options = {
  split: splitWords,
};

export type SelectiveCaseType =
  "camelCase" | "pascalCase" | "snakeCase" | "kebabCase" | "constantCase" | "dotCase" | "pascalSnakeCase";

export const SELECTIVE_CASE_OPTIONS: ReadonlyArray<{ title: string; value: SelectiveCaseType; example: string }> = [
  { title: "snake_case", value: "snakeCase", example: "foo_bar" },
  { title: "camelCase", value: "camelCase", example: "fooBar" },
  { title: "PascalCase", value: "pascalCase", example: "FooBar" },
  { title: "kebab-case", value: "kebabCase", example: "foo-bar" },
  { title: "CONSTANT_CASE", value: "constantCase", example: "FOO_BAR" },
  { title: "dot.case", value: "dotCase", example: "foo.bar" },
  { title: "Pascal_Snake_Case", value: "pascalSnakeCase", example: "Foo_Bar" },
];

const SELECTIVE_CASE_MATCHERS: Record<SelectiveCaseType, { regex: RegExp; validate?: (token: string) => boolean }> = {
  snakeCase: {
    regex: /(?<![A-Za-z0-9_])[a-z][a-z0-9]*(?:_[a-z0-9]+)+(?![A-Za-z0-9_])/g,
  },
  constantCase: {
    regex: /(?<![A-Za-z0-9_])[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+(?![A-Za-z0-9_])/g,
  },
  pascalSnakeCase: {
    regex: /(?<![A-Za-z0-9_])[A-Z][a-z0-9]*(?:_[A-Z][a-z0-9]*)+(?![A-Za-z0-9_])/g,
    validate: (token) => /[a-z]/.test(token),
  },
  kebabCase: {
    regex: /(?<![A-Za-z0-9_-])[a-z][a-z0-9]*(?:-[a-z0-9]+)+(?![A-Za-z0-9_-])/g,
  },
  dotCase: {
    regex: /(?<![A-Za-z0-9_])(?<!\.)[a-z][a-z0-9]*(?:\.[a-z0-9]+)+(?![A-Za-z0-9_])(?!\.[A-Za-z0-9])/g,
  },
  camelCase: {
    regex: /(?<![A-Za-z0-9_])[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*(?![A-Za-z0-9_])/g,
  },
  pascalCase: {
    regex: /(?<![A-Za-z0-9_])(?:[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*|[A-Z]{2,}[a-z]{2,}[A-Za-z0-9]*)(?![A-Za-z0-9_])/g,
  },
};

const URL_SPAN_REGEX = /https?:\/\/[^\s"'`<>()[\]{}]+|www\.[^\s"'`<>()[\]{}]+/gi;

function mapNonUrlSegments(line: string, onSegment: (segment: string) => string): string {
  const urlRegex = new RegExp(URL_SPAN_REGEX.source, URL_SPAN_REGEX.flags);
  let result = "";
  let lastIndex = 0;
  for (const match of line.matchAll(urlRegex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      result += onSegment(line.slice(lastIndex, start));
    }
    result += match[0];
    lastIndex = start + match[0].length;
  }
  if (lastIndex < line.length) {
    result += onSegment(line.slice(lastIndex));
  }
  return result;
}

export function detectSourceSelectiveCase(input: string, fallback: SelectiveCaseType = "snakeCase"): SelectiveCaseType {
  if (!input) {
    return fallback;
  }

  const nonUrlSegments: string[] = [];
  for (const line of splitLinesPreserveEmpty(input)) {
    if (!line) {
      continue;
    }
    mapNonUrlSegments(line, (segment) => {
      nonUrlSegments.push(segment);
      return segment;
    });
  }

  let bestCase: SelectiveCaseType = fallback;
  let bestCount = 0;

  for (const opt of SELECTIVE_CASE_OPTIONS) {
    const matcher = SELECTIVE_CASE_MATCHERS[opt.value];
    let count = 0;
    for (const segment of nonUrlSegments) {
      const regex = new RegExp(matcher.regex.source, matcher.regex.flags);
      for (const match of segment.matchAll(regex)) {
        const token = match[0];
        if (!matcher.validate || matcher.validate(token)) {
          count += 1;
        }
      }
    }
    if (count > bestCount) {
      bestCount = count;
      bestCase = opt.value;
    }
  }

  return bestCase;
}

function convertTokenToCase(token: string, toCase: SelectiveCaseType): string {
  switch (toCase) {
    case "camelCase":
      return camelCase(token, CHANGE_CASE_OPTIONS);
    case "pascalCase":
      return pascalCase(token, CHANGE_CASE_OPTIONS);
    case "snakeCase":
      return snakeCase(token, CHANGE_CASE_OPTIONS);
    case "kebabCase":
      return kebabCase(token, CHANGE_CASE_OPTIONS);
    case "constantCase":
      return constantCase(token, CHANGE_CASE_OPTIONS);
    case "dotCase":
      return dotCase(token, CHANGE_CASE_OPTIONS);
    case "pascalSnakeCase":
      return pascalSnakeCase(token, CHANGE_CASE_OPTIONS);
  }
}

export function convertCaseToCase(
  input: string,
  fromCase: SelectiveCaseType,
  toCase: SelectiveCaseType,
  occurrences?: string,
  onMatch?: (word: string, line: number) => void,
): string {
  const selected = occurrences?.trim() ? new Set(occurrences.split(",").map((n) => Number(n.trim()))) : undefined;
  if (selected && [...selected].some((n) => !Number.isSafeInteger(n) || n < 1))
    throw new Error("Specify positive occurrence numbers separated by commas.");
  let index = 0,
    lineNumber = 0;
  if (fromCase === toCase || !input) {
    return input;
  }
  const matcher = SELECTIVE_CASE_MATCHERS[fromCase];
  const replaceSegment = (segment: string): string => {
    const regex = new RegExp(matcher.regex.source, matcher.regex.flags);
    return segment.replace(regex, (token) => {
      if (matcher.validate && !matcher.validate(token)) {
        return token;
      }
      onMatch?.(token, lineNumber);
      index++;
      if (selected && !selected.has(index)) return token;
      return convertTokenToCase(token, toCase);
    });
  };

  return joinLines(
    splitLinesPreserveEmpty(input).map((line, i) => {
      lineNumber = i + 1;
      if (!line) {
        return line;
      }
      return mapNonUrlSegments(line, replaceSegment);
    }),
  );
}
