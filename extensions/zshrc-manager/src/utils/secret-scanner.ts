/**
 * Iterative shell-token scanner used by `secrets.ts` to find assignment
 * boundaries across quotes, parameter expansions, command/process
 * substitutions, arrays, and `case` blocks without recursion depth limits.
 */

import type { CaseFrame } from "../lib/parser/scan-state";

export type SecretScanFrame =
  | { kind: "squote" }
  | { kind: "ansic" }
  | { kind: "backtick" }
  | { kind: "dquote" }
  | { kind: "param"; braceDepth: number; inDoubleQuote: boolean }
  | {
      kind: "cmdsub";
      parenDepth: number;
      caseStack: CaseFrame[];
      atWordStart: boolean;
      atCmdStart: boolean;
    }
  | { kind: "array"; parenDepth: number };

/**
 * Advances one character/construct inside an active `SecretScanFrame` on `stack`.
 * Returns the next index `i` (or `line.length` when a `#` comment consumes the
 * remainder of a command substitution). Iterative — never recurses on input depth.
 */
export function advanceSecretFrame(line: string, i: number, stack: SecretScanFrame[]): number {
  const frame = stack[stack.length - 1]!;
  const ch = line[i]!;

  if (frame.kind === "squote") {
    if (ch === "'") stack.pop();
    return i + 1;
  }

  if (frame.kind === "ansic") {
    if (ch === "\\" && i + 1 < line.length) return i + 2;
    if (ch === "'") stack.pop();
    return i + 1;
  }

  if (frame.kind === "backtick") {
    if (ch === "\\" && i + 1 < line.length) return i + 2;
    if (ch === "`") stack.pop();
    return i + 1;
  }

  if (frame.kind === "dquote") {
    if (ch === "\\" && i + 1 < line.length) return i + 2;
    if (ch === "$" && line[i + 1] === "(") {
      stack.push({ kind: "cmdsub", parenDepth: 1, caseStack: [], atWordStart: true, atCmdStart: true });
      return i + 2;
    }
    if (ch === "$" && line[i + 1] === "{") {
      stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: true });
      return i + 2;
    }
    if (ch === "`") {
      stack.push({ kind: "backtick" });
      return i + 1;
    }
    if (ch === '"') stack.pop();
    return i + 1;
  }

  if (frame.kind === "param") {
    if (ch === "\\" && i + 1 < line.length) return i + 2;
    if (ch === '"') {
      stack.push({ kind: "dquote" });
      return i + 1;
    }
    if (!frame.inDoubleQuote && ch === "'") {
      stack.push({ kind: "squote" });
      return i + 1;
    }
    if (!frame.inDoubleQuote && ch === "$" && line[i + 1] === "'") {
      stack.push({ kind: "ansic" });
      return i + 2;
    }
    if ((ch === "$" || (!frame.inDoubleQuote && (ch === "<" || ch === ">"))) && line[i + 1] === "(") {
      stack.push({ kind: "cmdsub", parenDepth: 1, caseStack: [], atWordStart: true, atCmdStart: true });
      return i + 2;
    }
    if (ch === "$" && line[i + 1] === "{") {
      stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: frame.inDoubleQuote });
      return i + 2;
    }
    if (ch === "`") {
      stack.push({ kind: "backtick" });
      return i + 1;
    }
    if (ch === "{") frame.braceDepth += 1;
    else if (ch === "}") {
      frame.braceDepth -= 1;
      if (frame.braceDepth === 0) stack.pop();
    }
    return i + 1;
  }

  if (frame.kind === "array") {
    if (ch === "\\" && i + 1 < line.length) return i + 2;
    if (ch === "'") {
      stack.push({ kind: "squote" });
      return i + 1;
    }
    if (ch === "$" && line[i + 1] === "'") {
      stack.push({ kind: "ansic" });
      return i + 2;
    }
    if (ch === '"') {
      stack.push({ kind: "dquote" });
      return i + 1;
    }
    if ((ch === "$" || ch === "<" || ch === ">") && line[i + 1] === "(") {
      stack.push({ kind: "cmdsub", parenDepth: 1, caseStack: [], atWordStart: true, atCmdStart: true });
      return i + 2;
    }
    if (ch === "$" && line[i + 1] === "{") {
      stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: false });
      return i + 2;
    }
    if (ch === "`") {
      stack.push({ kind: "backtick" });
      return i + 1;
    }
    if (ch === "(") frame.parenDepth += 1;
    else if (ch === ")") {
      frame.parenDepth -= 1;
      if (frame.parenDepth === 0) stack.pop();
    }
    return i + 1;
  }

  // `cmdsub` frame (`$(...)`)
  if (ch === "\\" && i + 1 < line.length) {
    frame.atWordStart = false;
    frame.atCmdStart = false;
    return i + 2;
  }
  if (ch === "'") {
    frame.atWordStart = false;
    frame.atCmdStart = false;
    stack.push({ kind: "squote" });
    return i + 1;
  }
  if (ch === "$" && line[i + 1] === "'") {
    frame.atWordStart = false;
    frame.atCmdStart = false;
    stack.push({ kind: "ansic" });
    return i + 2;
  }
  if (ch === '"') {
    frame.atWordStart = false;
    frame.atCmdStart = false;
    stack.push({ kind: "dquote" });
    return i + 1;
  }
  if ((ch === "$" || ch === "<" || ch === ">") && line[i + 1] === "(") {
    frame.atWordStart = false;
    frame.atCmdStart = false;
    stack.push({ kind: "cmdsub", parenDepth: 1, caseStack: [], atWordStart: true, atCmdStart: true });
    return i + 2;
  }
  if (ch === "$" && line[i + 1] === "{") {
    frame.atWordStart = false;
    frame.atCmdStart = false;
    stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: false });
    return i + 2;
  }
  if (ch === "`") {
    frame.atWordStart = false;
    frame.atCmdStart = false;
    stack.push({ kind: "backtick" });
    return i + 1;
  }
  if (ch === "#" && frame.atWordStart) {
    return line.length;
  }
  if (ch === "(") {
    frame.parenDepth += 1;
    frame.atWordStart = true;
    frame.atCmdStart = true;
    return i + 1;
  }
  if (ch === ")") {
    const topCase = frame.caseStack[frame.caseStack.length - 1];
    if (topCase && topCase.phase !== "word" && topCase.parenDepth === frame.parenDepth) {
      frame.atWordStart = true;
      frame.atCmdStart = true;
      return i + 1;
    }
    frame.parenDepth -= 1;
    if (frame.parenDepth === 0) {
      stack.pop();
    } else if (topCase && topCase.phase !== "word" && topCase.parenDepth === frame.parenDepth) {
      frame.atWordStart = true;
      frame.atCmdStart = true;
    } else {
      frame.atWordStart = false;
      frame.atCmdStart = false;
    }
    return i + 1;
  }
  if (frame.atWordStart) {
    const rest = line.slice(i);
    const topCase = frame.caseStack[frame.caseStack.length - 1];
    if (topCase && topCase.phase === "word") {
      if (/^in(?=$|[ \t;#])/.test(rest)) {
        topCase.phase = "body-in";
        frame.atCmdStart = true;
        frame.atWordStart = false;
        return i + 2;
      }
      if (ch === "{") {
        topCase.phase = "body-brace";
        topCase.braceDepth = 1;
        frame.atCmdStart = true;
        frame.atWordStart = true;
        return i + 1;
      }
    } else if (frame.atCmdStart) {
      if (/^case(?=$|[ \t])/.test(rest)) {
        frame.caseStack.push({ parenDepth: frame.parenDepth, phase: "word", braceDepth: 0 });
        frame.atWordStart = false;
        frame.atCmdStart = false;
        return i + 4;
      }
      if (/^esac(?=$|[ \t;&|)#<>])/.test(rest)) {
        if (topCase && topCase.phase === "body-in") {
          frame.caseStack.pop();
        }
        frame.atWordStart = false;
        frame.atCmdStart = false;
        return i + 4;
      }
      const prefixKw = /^(if|then|elif|else|while|until|do|time|coproc|!)(?=$|[ \t;&|({#])/.exec(rest);
      if (prefixKw) {
        frame.atWordStart = false;
        return i + prefixKw[1]!.length;
      }
    }
  }
  if (/[;&|]/.test(ch)) {
    frame.atWordStart = true;
    frame.atCmdStart = true;
  } else if (
    ch === "{" &&
    frame.atWordStart &&
    frame.atCmdStart &&
    (i + 1 >= line.length || /[ \t#]/.test(line[i + 1]!))
  ) {
    const topCase = frame.caseStack[frame.caseStack.length - 1];
    if (topCase && topCase.phase === "body-brace") {
      topCase.braceDepth += 1;
    }
    frame.atWordStart = true;
    frame.atCmdStart = true;
  } else if (ch === "}" && frame.atWordStart) {
    const topCase = frame.caseStack[frame.caseStack.length - 1];
    if (topCase && topCase.phase === "body-brace") {
      topCase.braceDepth -= 1;
      if (topCase.braceDepth === 0) {
        frame.caseStack.pop();
      }
    }
    frame.atWordStart = false;
    frame.atCmdStart = false;
  } else if (ch === " " || ch === "\t") {
    frame.atWordStart = true;
  } else {
    frame.atWordStart = false;
    frame.atCmdStart = false;
  }
  return i + 1;
}

/**
 * Iteratively scans a single shell line and returns the end index of one value
 * token starting at `start` (handling `'...'`, `"..."`, `$'...'`, array
 * literals `(...)`, nested `$(...)` with `case ... esac`/`case ... { ... }`,
 * `${...}`, backtick substitutions, and backslash escapes, stopping only at
 * ASCII whitespace or command separators `;`/`&`/`|`). Uses an explicit heap
 * stack so arbitrarily deep nesting never overflows the call stack or drops
 * subsequent assignments.
 */
export function scanShellValueTokenEnd(line: string, start: number, stopAtCloseParen = false): number {
  const stack: SecretScanFrame[] = [];
  let i = start;

  if (line[i] === "(") {
    stack.push({ kind: "array", parenDepth: 1 });
    i += 1;
    while (i < line.length && stack.length > 0) {
      i = advanceSecretFrame(line, i, stack);
    }
    return stack.length === 0 ? i : line.length;
  }

  while (i < line.length) {
    if (stack.length > 0) {
      i = advanceSecretFrame(line, i, stack);
      continue;
    }
    const ch = line[i]!;
    if (ch === "'") {
      stack.push({ kind: "squote" });
      i += 1;
      continue;
    }
    if (ch === '"') {
      stack.push({ kind: "dquote" });
      i += 1;
      continue;
    }
    if (ch === "$" && line[i + 1] === "'") {
      stack.push({ kind: "ansic" });
      i += 2;
      continue;
    }
    if ((ch === "$" || ch === "<" || ch === ">") && line[i + 1] === "(") {
      stack.push({ kind: "cmdsub", parenDepth: 1, caseStack: [], atWordStart: true, atCmdStart: true });
      i += 2;
      continue;
    }
    if (ch === "$" && line[i + 1] === "{") {
      stack.push({ kind: "param", braceDepth: 1, inDoubleQuote: false });
      i += 2;
      continue;
    }
    if (ch === "`") {
      stack.push({ kind: "backtick" });
      i += 1;
      continue;
    }
    if (ch === "\\" && i + 1 < line.length) {
      i += 2;
      continue;
    }
    if (/[ \t;&|]/.test(ch) || (stopAtCloseParen && ch === ")")) {
      break;
    }
    i += 1;
  }
  return i;
}
