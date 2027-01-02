/**
 * Source declaration matching and file-existence guard extraction
 * (`[ -f x ] && source x`, `[[ -r x ]] && . x`, `if [ -f x ]; then ...`).
 */

import { PARSING_CONSTANTS } from "../../constants";
import { expandUserPath } from "../resolve";
import { hasBalancedQuotes } from "./line-matchers";
import type { ConditionalFrame, FileGuardSpec } from "./scan-state";

const P = PARSING_CONSTANTS.PATTERNS;

// Disjoint alternatives (excluding `\\` from the ordinary char class) prevent
// catastrophic regex backtracking while preserving word-internal `#` (e.g.
// `/tmp/extra#local.zsh`) and rejecting comment tokens starting with `#`.
const SHELL_OPERAND_SRC = `(?!#)(?:"(?:[^"\\\\]|\\\\.)*"|'[^']*'|\\$\\((?:[^()]|\\([^()]*\\))*\\)|[<>]\\((?:[^()]|\\([^()]*\\))*\\)|\\\\.|[^\\s'"\\\\;&|<>()])+`;

const COMPLETE_FILE_GUARD_PATTERN = new RegExp(
  `^(?:\\[\\[[ \\t]+-(f|r|e|s|a)[ \\t]+(${SHELL_OPERAND_SRC})[ \\t]+\\]\\]|\\[[ \\t]+-(f|r|e|s|a)[ \\t]+(${SHELL_OPERAND_SRC})[ \\t]+\\]|test[ \\t]+-(f|r|e|s|a)[ \\t]+(${SHELL_OPERAND_SRC}))$`,
);

const INLINE_AND_SOURCE_PATTERN = new RegExp(
  `^(?:\\s*)(.+?)[ \\t]*&&[ \\t]*(?:source|\\\\?\\.)[ \\t]+(?:--[ \\t]+)?(${SHELL_OPERAND_SRC})(?=$|[\\s;&|<>)])`,
);

const INLINE_IF_SOURCE_PATTERN = new RegExp(
  `^(?:\\s*)if[ \\t]+(.+?);[ \\t]*then[ \\t]+(?:source|\\\\?\\.)[ \\t]+(?:--[ \\t]+)?(${SHELL_OPERAND_SRC})(?:[ \\t]+[^;]+?)?(?:[ \\t]*(?:;[ \\t]*fi)?[ \\t]*(?:#.*)?)?$`,
);

const SINGLE_FILE_TEST_PATTERN = new RegExp(`^-(f|r|e|s|a)[ \\t]+(${SHELL_OPERAND_SRC})$`);

/**
 * Strips any unquoted shell comment (`#` at start of word) from a condition
 * snippet so commented-out tests (`if true; then # [ -f x ]`) never look like
 * live guards.
 */
function stripUnquotedComment(text: string): string {
  let quote: '"' | "'" | null = null;
  let atWordStart = true;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quote === "'") {
      if (ch === "'") quote = null;
      atWordStart = false;
      continue;
    }
    if (ch === "\\") {
      i += 1;
      atWordStart = false;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      atWordStart = false;
      continue;
    }
    if (ch === "#" && atWordStart) {
      return text.slice(0, i);
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      atWordStart = false;
      continue;
    }
    atWordStart = /[\s;&|]/.test(ch);
  }
  return text;
}

/**
 * Splits a shell condition strictly on unquoted `&&` clauses while rejecting
 * any condition list that contains unquoted `;`, `||`, single `|`, single `&`,
 * or POSIX `-o` disjunctions (where an earlier file test no longer guarantees
 * branch control). Returns `null` for unsupported/disjunctive conditions.
 */
function splitStrictAndClauses(cond: string): string[] | null {
  const clauses: string[] = [];
  let quote: '"' | "'" | null = null;
  let inDoubleBracket = false;
  let start = 0;
  for (let i = 0; i < cond.length; i += 1) {
    const ch = cond[i]!;
    if (quote === "'") {
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (
      !inDoubleBracket &&
      ch === "[" &&
      cond[i + 1] === "[" &&
      (i === 0 || /\s/.test(cond[i - 1]!)) &&
      i + 2 < cond.length &&
      /\s/.test(cond[i + 2]!)
    ) {
      inDoubleBracket = true;
      i += 1;
      continue;
    }
    if (
      inDoubleBracket &&
      ch === "]" &&
      cond[i + 1] === "]" &&
      i > 0 &&
      /\s/.test(cond[i - 1]!) &&
      (i + 2 === cond.length || /[\s;&|]/.test(cond[i + 2]!))
    ) {
      inDoubleBracket = false;
      i += 1;
      continue;
    }
    if (ch === ";" || ch === "|") {
      return null;
    }
    if (ch === "&") {
      if (cond[i + 1] === "&") {
        if (!inDoubleBracket) {
          clauses.push(cond.slice(start, i).trim());
          start = i + 2;
        }
        i += 1;
        continue;
      }
      return null;
    }
  }
  if (quote !== null || inDoubleBracket) return null;
  clauses.push(cond.slice(start).trim());
  return clauses.filter((c) => c.length > 0);
}

/**
 * Extracts all positive file-existence/readability guards (`-f`, `-r`, `-e`,
 * `-s`, `-a`) that MUST succeed for the condition to pass. Recognizes complete
 * anchored guard clauses joined strictly by `&&` (including compound
 * `[[ -f x && -r x ]]`), while returning `[]` for `;` lists, `||` / `-o`
 * disjunctions, negations, or quoted test strings.
 */
export function extractFileGuards(conditionText: string): FileGuardSpec[] {
  const withoutComment = stripUnquotedComment(conditionText).trim();
  const condOnly = withoutComment
    .replace(/^(?:if|elif)[ \t]+/, "")
    .replace(/;\s*then\b.*$/, "")
    .trim();
  const clauses = splitStrictAndClauses(condOnly);
  if (!clauses || clauses.length === 0) {
    return [];
  }
  const guards: FileGuardSpec[] = [];
  for (const clause of clauses) {
    const match = clause.match(COMPLETE_FILE_GUARD_PATTERN);
    if (match) {
      const flag = match[1] ?? match[3] ?? match[5];
      const operand = match[2] ?? match[4] ?? match[6];
      if (flag && operand) {
        guards.push({ flag, operand });
      }
      continue;
    }
    // Support compound `[[ -f x && -r x ]]` (no outer negation, no grouping/||)
    if (clause.startsWith("[[") && clause.endsWith("]]")) {
      const inner = clause.slice(2, -2).trim();
      if (!inner || inner.startsWith("!") || inner.startsWith("(")) continue;
      const innerClauses = splitStrictAndClauses(inner);
      if (!innerClauses) continue;
      for (const sub of innerClauses) {
        const subMatch = sub.match(SINGLE_FILE_TEST_PATTERN);
        if (subMatch?.[1] && subMatch[2]) {
          guards.push({ flag: subMatch[1], operand: subMatch[2] });
        }
      }
    }
  }
  return guards;
}

function stripSimpleOuterQuotes(value: string): string {
  if (value.length >= 2) {
    const first = value[0];
    if ((first === '"' || first === "'") && value.endsWith(first)) {
      return value.slice(1, -1);
    }
  }
  return value;
}

function doesGuardProtectSource(guard: FileGuardSpec, sourceOperand: string): boolean {
  const sentinelHome = "/__zshrc_guard_home__";
  const expandedGuard = expandUserPath(guard.operand, sentinelHome);
  const expandedSource = expandUserPath(sourceOperand, sentinelHome);

  if (expandedGuard !== null && expandedSource !== null) {
    return expandedGuard === expandedSource;
  }

  return stripSimpleOuterQuotes(guard.operand) === stripSimpleOuterQuotes(sourceOperand);
}

function isProtectedByActiveGuard(sourceOperand: string, stack: readonly ConditionalFrame[]): boolean {
  return stack.some(
    (frame) =>
      frame.kind === "if" &&
      !frame.inCondition &&
      frame.fileGuards !== undefined &&
      frame.fileGuards.some((guard) => doesGuardProtectSource(guard, sourceOperand)),
  );
}

/**
 * Matches plain `source <path>`, POSIX `. <path>` / `\. <path>` (with optional
 * `--`), inline guarded `[ -f x ] && source x` / `[[ -r x ]] && . x` /
 * `test -f x && ...`, and inline `if [ -f x ]; then source x [args]; fi`.
 */
export function matchSourceDeclaration(
  raw: string,
  stack: readonly ConditionalFrame[],
): { path: string; guarded: boolean } | null {
  const uncommented = stripUnquotedComment(raw);

  const inlineIf = uncommented.match(INLINE_IF_SOURCE_PATTERN);
  if (inlineIf?.[1] && inlineIf[2] && hasBalancedQuotes(inlineIf[1])) {
    const guards = extractFileGuards(inlineIf[1]);
    return {
      path: inlineIf[2],
      guarded:
        guards.some((g) => doesGuardProtectSource(g, inlineIf[2]!)) || isProtectedByActiveGuard(inlineIf[2], stack),
    };
  }

  const inlineAnd = uncommented.match(INLINE_AND_SOURCE_PATTERN);
  if (inlineAnd?.[1] && inlineAnd[2]) {
    const lhs = inlineAnd[1];
    // Only treat `&& source` as a source line when the LHS is a complete,
    // quote-balanced test guard (`[`, `[[`, or `test`)
    if (/^(?:\[\[|\[|test\b)/.test(lhs.trim()) && hasBalancedQuotes(lhs)) {
      const guards = extractFileGuards(lhs);
      return {
        path: inlineAnd[2],
        guarded:
          guards.some((g) => doesGuardProtectSource(g, inlineAnd[2]!)) || isProtectedByActiveGuard(inlineAnd[2], stack),
      };
    }
  }

  const plain = uncommented.match(P.SOURCE);
  if (plain?.[1]) {
    return {
      path: plain[1],
      guarded: isProtectedByActiveGuard(plain[1], stack),
    };
  }

  return null;
}
