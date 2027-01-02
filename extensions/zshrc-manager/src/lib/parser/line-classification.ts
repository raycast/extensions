/**
 * Write-safety line classification: validates self-contained single-line
 * declarations and classifies non-executable / multiline continuation regions.
 */

import { multilineArrayInteriorLines } from "./arrays";
import { createConditionalState, isInsideQuotedString } from "./scan-state";
import { scanShellLine } from "./shell-line-scanner";

/**
 * Returns true when `rawLine` is a complete, self-contained single-line shell
 * declaration with:
 * - no trailing unescaped line continuation (`\`),
 * - no unclosed quotes (`'`, `"`, `$'`, `` ` ``),
 * - no unclosed substitutions or groups (`$(...)`, `$((...))`, `((...))`,
 *   `<(...)`, `>(...)`, `${...}`, `(...)`, including `case` / `#` comments inside them),
 * - no unmatched closing `)` or `}` that belongs to an enclosing multiline
 *   construct (`export FOO=bar)`), and
 * - no attached here-document opener (`<<EOF`).
 *
 * Used by scoped/exact-line writers to refuse partial edits/deletes that would
 * leave orphaned continuation lines or strip an enclosing delimiter.
 */
export function isCompleteSingleLineDeclaration(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  if (trimmed.length === 0) return false;

  // First run the case- and comment-aware shell scanner so multiline openers
  // like `export FOO=$(case $y in foo)`, `export FOO=<(cat # )`,
  // `export FOO=(alpha # )`, and `export FOO=bar<<EOF` fail closed.
  const scanState = createConditionalState();
  const { heredocs } = scanShellLine(trimmed, scanState);
  if (
    heredocs.length > 0 ||
    scanState.quote !== null ||
    scanState.subshells.length > 0 ||
    scanState.arithStack.length > 0 ||
    scanState.arrayDepth > 0
  ) {
    return false;
  }

  type SingleLineFrame =
    | { kind: "squote" }
    | { kind: "ansic" }
    | { kind: "backtick" }
    | { kind: "dquote" }
    | { kind: "param"; braceDepth: number; inDoubleQuote: boolean }
    | { kind: "paren"; parenDepth: number };

  const stack: SingleLineFrame[] = [];
  let atWordStart = true;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!;
    const top = stack[stack.length - 1];

    if (top?.kind === "squote") {
      if (ch === "'") stack.pop();
      continue;
    }
    if (top?.kind === "ansic") {
      if (ch === "\\") {
        if (i + 1 >= trimmed.length) return false;
        i += 1;
        continue;
      }
      if (ch === "'") stack.pop();
      continue;
    }
    if (top?.kind === "backtick") {
      if (ch === "\\") {
        if (i + 1 >= trimmed.length) return false;
        i += 1;
        continue;
      }
      if (ch === "`") stack.pop();
      continue;
    }
    if (top?.kind === "dquote") {
      if (ch === "\\") {
        if (i + 1 >= trimmed.length) return false;
        i += 1;
        continue;
      }
      if (ch === "$" && trimmed[i + 1] === "(") {
        stack.push({ kind: "paren", parenDepth: 1 });
        i += 1;
        continue;
      }
      if (ch === "$" && trimmed[i + 1] === "{") {
        stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: true });
        i += 1;
        continue;
      }
      if (ch === "`") {
        stack.push({ kind: "backtick" });
        continue;
      }
      if (ch === '"') stack.pop();
      continue;
    }
    if (top?.kind === "param") {
      if (ch === "\\") {
        if (i + 1 >= trimmed.length) return false;
        i += 1;
        continue;
      }
      if (ch === '"') {
        stack.push({ kind: "dquote" });
        continue;
      }
      if (!top.inDoubleQuote && ch === "'") {
        stack.push({ kind: "squote" });
        continue;
      }
      if (!top.inDoubleQuote && ch === "$" && trimmed[i + 1] === "'") {
        stack.push({ kind: "ansic" });
        i += 1;
        continue;
      }
      if (ch === "$" && trimmed[i + 1] === "(") {
        stack.push({ kind: "paren", parenDepth: 1 });
        i += 1;
        continue;
      }
      if (ch === "$" && trimmed[i + 1] === "{") {
        stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: top.inDoubleQuote });
        i += 1;
        continue;
      }
      if (ch === "`") {
        stack.push({ kind: "backtick" });
        continue;
      }
      if (ch === "{") top.braceDepth += 1;
      else if (ch === "}") {
        top.braceDepth -= 1;
        if (top.braceDepth === 0) stack.pop();
      }
      continue;
    }
    if (top?.kind === "paren") {
      if (ch === "\\") {
        if (i + 1 >= trimmed.length) return false;
        i += 1;
        continue;
      }
      if (ch === "'") {
        stack.push({ kind: "squote" });
        continue;
      }
      if (ch === "$" && trimmed[i + 1] === "'") {
        stack.push({ kind: "ansic" });
        i += 1;
        continue;
      }
      if (ch === '"') {
        stack.push({ kind: "dquote" });
        continue;
      }
      if (ch === "$" && trimmed[i + 1] === "(") {
        stack.push({ kind: "paren", parenDepth: 1 });
        i += 1;
        continue;
      }
      if (ch === "$" && trimmed[i + 1] === "{") {
        stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: false });
        i += 1;
        continue;
      }
      if (ch === "`") {
        stack.push({ kind: "backtick" });
        continue;
      }
      if (ch === "(") top.parenDepth += 1;
      else if (ch === ")") {
        top.parenDepth -= 1;
        if (top.parenDepth === 0) stack.pop();
      }
      continue;
    }

    // Top-level unquoted shell code
    if (ch === "\\") {
      if (i + 1 >= trimmed.length) return false;
      i += 1;
      atWordStart = false;
      continue;
    }
    if (ch === "#" && atWordStart) {
      break;
    }
    if (ch === "'") {
      stack.push({ kind: "squote" });
      atWordStart = false;
      continue;
    }
    if (ch === "$" && trimmed[i + 1] === "'") {
      stack.push({ kind: "ansic" });
      i += 1;
      atWordStart = false;
      continue;
    }
    if (ch === '"') {
      stack.push({ kind: "dquote" });
      atWordStart = false;
      continue;
    }
    if (ch === "`") {
      stack.push({ kind: "backtick" });
      atWordStart = false;
      continue;
    }
    if ((ch === "$" || ch === "<" || ch === ">") && trimmed[i + 1] === "(") {
      stack.push({ kind: "paren", parenDepth: 1 });
      i += 1;
      atWordStart = false;
      continue;
    }
    if (ch === "$" && trimmed[i + 1] === "{") {
      stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: false });
      i += 1;
      atWordStart = false;
      continue;
    }
    if (ch === "(") {
      stack.push({ kind: "paren", parenDepth: 1 });
      atWordStart = false;
      continue;
    }
    // Unmatched closing delimiter belongs to an enclosing multiline construct
    if (ch === ")" || ch === "}") {
      return false;
    }
    atWordStart = /[\s;&|]/.test(ch);
  }

  return stack.length === 0;
}

/** Returns true when `text` ends with an odd number of trailing backslashes (escaped newline continuation). */
function endsWithUnescapedBackslash(text: string): boolean {
  let count = 0;
  for (let i = text.length - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    count += 1;
  }
  return count % 2 === 1;
}

/**
 * Classifies 1-based physical line numbers that contain literal/non-executable
 * content — here-document bodies, multiline array interiors (including ordinary
 * arrays and arrays containing multiline command substitutions), and multiline
 * quoted-string continuation lines — plus multiline command-substitution
 * interiors (`subshellInteriorLines`) and lines continuing a preceding trailing
 * `\`, `&&`, `||`, or `|` (`continuedLines`), using the exact same scanner rules
 * as `extractDetailed` so parsers, section detectors, and scoped writers never
 * disagree.
 */
export function nonExecutableLineNumbers(content: string): {
  heredocLines: Set<number>;
  arrayInterior: Set<number>;
  quoteContinuationLines: Set<number>;
  subshellInteriorLines: Set<number>;
  continuedLines: Set<number>;
} {
  const lines = content.split(/\r?\n/);
  const heredocLines = new Set<number>();
  const quoteContinuationLines = new Set<number>();
  const subshellInteriorLines = new Set<number>();
  const continuedLines = new Set<number>();
  const arrayInterior = multilineArrayInteriorLines(content);
  const state = createConditionalState();
  let prevContinuedByBackslash = false;
  let prevContinuedByOperator = false;

  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    if (raw === undefined) continue;
    const lineNum = index + 1;

    if (state.heredocs.length > 0) {
      heredocLines.add(lineNum);
      const active = state.heredocs[0]!;
      const candidate = active.stripTabs ? raw.replace(/^\t+/, "") : raw;
      if (candidate === active.delimiter) {
        state.heredocs.shift();
      }
      continue;
    }

    if (prevContinuedByBackslash) {
      // Escaped newline always joins the very next physical line (even if blank)
      continuedLines.add(lineNum);
    }

    if (raw.trim().length === 0) {
      prevContinuedByBackslash = false;
      continue;
    }

    const trimmed = raw.trim();
    const startedInQuotedString = isInsideQuotedString(state);
    if (prevContinuedByOperator && !startedInQuotedString && !trimmed.startsWith("#")) {
      continuedLines.add(lineNum);
    }
    if (state.arrayDepth > 0) {
      arrayInterior.add(lineNum);
    }
    if (startedInQuotedString) {
      quoteContinuationLines.add(lineNum);
    } else if (state.subshells.length > 0) {
      subshellInteriorLines.add(lineNum);
    }
    if (!startedInQuotedString && trimmed.startsWith("#")) {
      prevContinuedByBackslash = false;
      continue;
    }
    // `scanShellLine` is strictly linear O(N) (no backtracking regexes), so
    // running it even on lines > MAX_LINE_LENGTH preserves exact quote,
    // subshell, heredoc, array, and continuation state across overlong lines.
    const { heredocs: opened, endsWithContinuationOp } = scanShellLine(trimmed, state);
    if (opened.length > 0) {
      state.heredocs.push(...opened);
    }
    const inUnquotedCode = !isInsideQuotedString(state) && state.arithStack.length === 0 && state.arrayDepth === 0;
    const rawNoTrailingSpaces = raw.replace(/[ \t]+$/, "");
    prevContinuedByBackslash = inUnquotedCode && endsWithUnescapedBackslash(rawNoTrailingSpaces);
    prevContinuedByOperator = endsWithContinuationOp;
  }

  return { heredocLines, arrayInterior, quoteContinuationLines, subshellInteriorLines, continuedLines };
}
