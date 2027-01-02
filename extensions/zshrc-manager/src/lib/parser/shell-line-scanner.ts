/**
 * Single-pass shell line scanner for quotes, nested `$(...)` / `<(...)` / `>(...)`
 * subshells, `((...))` arithmetic, array depth, and here-document openers.
 */

import { parseHeredocDelimiter } from "./heredocs";
import { isInsideQuotedString, type ConditionalState, type HeredocState } from "./scan-state";

/**
 * Single-pass shell line scanner that advances `state.quote`, `state.subshells`,
 * and `state.arithStack` across physical lines while simultaneously extracting:
 * - `controlFlow`: unquoted, non-comment top-level control flow text
 * - `heredocs`: all here-document openers (`<<EOF`, `<<'EOF'`, `<<''`, `<<B!`,
 *   including inside unquoted `$(...)` subshells) while ignoring `<<<`
 *   here-strings, `<<` bit-shifts in `(( ... ))` / `$(( ... ))` arithmetic,
 *   and `<<` inside comments or quotes.
 */
export function scanShellLine(
  rawLine: string,
  state: ConditionalState,
): { controlFlow: string; heredocs: HeredocState[]; endsWithContinuationOp: boolean } {
  let quote = state.quote;
  const { subshells, arithStack } = state;
  const detected: HeredocState[] = [];
  let out = "";
  let lastNonSpace2 = "";
  let lastNonSpace1 = "";
  const recordUnquotedTokenChar = (c: string) => {
    if (!/\s/.test(c)) {
      lastNonSpace2 = lastNonSpace1;
      lastNonSpace1 = c;
    }
  };
  let atWordStart = quote === null && subshells.length === 0 && arithStack.length === 0;
  let subAtWordStart =
    subshells.length > 0 &&
    subshells[subshells.length - 1]!.quote === null &&
    subshells[subshells.length - 1]!.paramBraceDepth === 0;
  if (
    subshells.length > 0 &&
    subshells[subshells.length - 1]!.quote === null &&
    subshells[subshells.length - 1]!.paramBraceDepth === 0
  ) {
    const topSub = subshells[subshells.length - 1]!;
    if (!topSub.continuedFromBackslash) {
      topSub.atCmdStart = true;
    }
    topSub.continuedFromBackslash = false;
  }

  for (let i = 0; i < rawLine.length; i += 1) {
    const ch = rawLine[i]!;

    // 1. Inside `(( ... ))` or `$(( ... ))` arithmetic — `<<` is a bit shift, never a heredoc
    if (arithStack.length > 0) {
      atWordStart = false;
      subAtWordStart = false;
      if (ch === "(") {
        arithStack[arithStack.length - 1]! += 1;
        continue;
      }
      if (ch === ")") {
        const inner = arithStack[arithStack.length - 1]!;
        if (inner > 0) {
          arithStack[arithStack.length - 1] = inner - 1;
          continue;
        }
        if (rawLine[i + 1] === ")") {
          arithStack.pop();
          i += 1;
          continue;
        }
      }
      continue;
    }

    // 2. Inside a `$(...)` command substitution (opened in unquoted or double-quoted shell code)
    if (subshells.length > 0) {
      atWordStart = false;
      const frame = subshells[subshells.length - 1]!;
      if (frame.quote === "'") {
        if (ch === "'") frame.quote = null;
        subAtWordStart = false;
        continue;
      }
      if (frame.quote === "$'") {
        if (ch === "\\") {
          i += 1;
          subAtWordStart = false;
          continue;
        }
        if (ch === "'") frame.quote = null;
        subAtWordStart = false;
        continue;
      }
      if (frame.quote === '"') {
        if (ch === "\\") {
          i += 1;
          subAtWordStart = false;
          continue;
        }
        if (ch === "$" && rawLine[i + 1] === "(" && rawLine[i + 2] === "(") {
          arithStack.push(0);
          i += 2;
          subAtWordStart = false;
          continue;
        }
        if (ch === "$" && rawLine[i + 1] === "(") {
          subshells.push({
            quote: null,
            parenDepth: 1,
            caseStack: [],
            atCmdStart: true,
            paramBraceDepth: 0,
            continuedFromBackslash: false,
          });
          i += 1;
          subAtWordStart = true;
          continue;
        }
        if (ch === '"') frame.quote = null;
        subAtWordStart = false;
        continue;
      }
      // Inside an unquoted `${...}` parameter expansion inside `$(...)`:
      // `#`, `)`, `<<`, and `case`/`esac` are expansion syntax, not comments or subshell closers.
      if (frame.paramBraceDepth > 0) {
        if (ch === "\\") {
          i += 1;
          subAtWordStart = false;
          frame.atCmdStart = false;
          continue;
        }
        if (ch === "$" && rawLine[i + 1] === "'") {
          frame.quote = "$'";
          i += 1;
          subAtWordStart = false;
          frame.atCmdStart = false;
          continue;
        }
        if (ch === '"' || ch === "'") {
          frame.quote = ch;
          subAtWordStart = false;
          frame.atCmdStart = false;
          continue;
        }
        if (ch === "$" && rawLine[i + 1] === "(" && rawLine[i + 2] === "(") {
          arithStack.push(0);
          i += 2;
          subAtWordStart = false;
          frame.atCmdStart = false;
          continue;
        }
        if (ch === "$" && rawLine[i + 1] === "(") {
          subshells.push({
            quote: null,
            parenDepth: 1,
            caseStack: [],
            atCmdStart: true,
            paramBraceDepth: 0,
            continuedFromBackslash: false,
          });
          i += 1;
          subAtWordStart = true;
          continue;
        }
        if (ch === "$" && rawLine[i + 1] === "{") {
          frame.paramBraceDepth += 1;
          i += 1;
          subAtWordStart = false;
          frame.atCmdStart = false;
          continue;
        }
        if (ch === "{") {
          frame.paramBraceDepth += 1;
        } else if (ch === "}") {
          frame.paramBraceDepth -= 1;
        }
        subAtWordStart = false;
        frame.atCmdStart = false;
        continue;
      }
      // Unquoted command code inside `$(...)`
      if (ch === "\\") {
        if (i + 1 >= rawLine.length) {
          // Escaped newline is deleted by the shell lexer — preserve `atCmdStart`
          // so `$(\` + `\ncase` keeps command-start while `printf x \` + `\ncase` stays argument position.
          frame.continuedFromBackslash = true;
        } else {
          frame.atCmdStart = false;
          recordUnquotedTokenChar("x");
        }
        i += 1;
        subAtWordStart = false;
        continue;
      }
      if (ch === "$" && rawLine[i + 1] === "'") {
        frame.quote = "$'";
        i += 1;
        subAtWordStart = false;
        frame.atCmdStart = false;
        recordUnquotedTokenChar("x");
        continue;
      }
      if (ch === "$" && rawLine[i + 1] === "{") {
        frame.paramBraceDepth = 1;
        i += 1;
        subAtWordStart = false;
        frame.atCmdStart = false;
        recordUnquotedTokenChar("x");
        continue;
      }
      if (ch === '"' || ch === "'") {
        frame.quote = ch;
        subAtWordStart = false;
        frame.atCmdStart = false;
        recordUnquotedTokenChar("x");
        continue;
      }
      if (ch === "#" && subAtWordStart) {
        break;
      }
      if (ch === "$" && rawLine[i + 1] === "(" && rawLine[i + 2] === "(") {
        arithStack.push(0);
        i += 2;
        subAtWordStart = false;
        frame.atCmdStart = false;
        recordUnquotedTokenChar("x");
        continue;
      }
      if (ch === "$" && rawLine[i + 1] === "(") {
        subshells.push({
          quote: null,
          parenDepth: 1,
          caseStack: [],
          atCmdStart: true,
          paramBraceDepth: 0,
          continuedFromBackslash: false,
        });
        i += 1;
        subAtWordStart = true;
        recordUnquotedTokenChar("x");
        continue;
      }
      if (ch === "(" && rawLine[i + 1] === "(") {
        arithStack.push(0);
        i += 1;
        subAtWordStart = false;
        frame.atCmdStart = false;
        recordUnquotedTokenChar("x");
        continue;
      }
      if (ch === "(") {
        frame.parenDepth += 1;
        subAtWordStart = true;
        frame.atCmdStart = true;
        recordUnquotedTokenChar("(");
        continue;
      }
      if (ch === ")") {
        recordUnquotedTokenChar(")");
        const topCase = frame.caseStack[frame.caseStack.length - 1];
        if (topCase && topCase.phase !== "word" && topCase.parenDepth === frame.parenDepth) {
          // `case` arm pattern terminator (`foo)`) — does not close the enclosing `$(...)`
          subAtWordStart = true;
          frame.atCmdStart = true;
          continue;
        }
        frame.parenDepth -= 1;
        if (frame.parenDepth === 0) {
          subshells.pop();
          // Keep word continuity after a nested `$(...)`: `$(echo $(foo)#bar)` is one word
          subAtWordStart = false;
          if (subshells.length > 0 && subshells[subshells.length - 1]!.quote === null) {
            subshells[subshells.length - 1]!.atCmdStart = false;
          }
        } else if (topCase && topCase.phase !== "word" && topCase.parenDepth === frame.parenDepth) {
          // Closed optional leading `(` of a `case` arm pattern (`(foo)`)
          subAtWordStart = true;
          frame.atCmdStart = true;
        } else {
          subAtWordStart = false;
          frame.atCmdStart = false;
        }
        continue;
      }
      if ((ch === "<" || ch === ">") && rawLine[i + 1] === "(") {
        frame.atCmdStart = false;
        subshells.push({
          quote: null,
          parenDepth: 1,
          caseStack: [],
          atCmdStart: true,
          paramBraceDepth: 0,
          continuedFromBackslash: false,
        });
        i += 1;
        subAtWordStart = true;
        continue;
      }
      if (ch === "<" && rawLine[i + 1] === "<") {
        if (rawLine[i + 2] === "<") {
          i += 2;
          subAtWordStart = false;
          frame.atCmdStart = false;
          continue;
        }
        const parsed = parseHeredocDelimiter(rawLine, i + 2);
        if (parsed) {
          detected.push(parsed.state);
          i = parsed.endIndex - 1;
        } else {
          i += 1;
        }
        subAtWordStart = false;
        frame.atCmdStart = false;
        continue;
      }
      if (subAtWordStart) {
        const rest = rawLine.slice(i, i + 10);
        const topCase = frame.caseStack[frame.caseStack.length - 1];
        if (topCase && topCase.phase === "word") {
          if (/^in(?=$|[\s;#])/.test(rest)) {
            topCase.phase = "body-in";
            frame.atCmdStart = true;
            subAtWordStart = false;
            i += 1;
            continue;
          }
          if (ch === "{") {
            topCase.phase = "body-brace";
            topCase.braceDepth = 1;
            frame.atCmdStart = true;
            subAtWordStart = true;
            continue;
          }
        } else if (frame.atCmdStart) {
          if (/^case(?=$|\s)/.test(rest)) {
            frame.caseStack.push({ parenDepth: frame.parenDepth, phase: "word", braceDepth: 0 });
            frame.atCmdStart = false;
            subAtWordStart = false;
            i += 3;
            continue;
          }
          if (/^esac(?=$|[\s;&|)#<>])/.test(rest)) {
            if (topCase && topCase.phase === "body-in") {
              frame.caseStack.pop();
            }
            frame.atCmdStart = false;
            subAtWordStart = false;
            i += 3;
            continue;
          }
          const prefixKw = /^(if|then|elif|else|while|until|do|time|coproc|!)(?=$|[\s;&|({#])/.exec(rest);
          if (prefixKw) {
            subAtWordStart = false;
            i += prefixKw[1]!.length - 1;
            continue;
          }
        }
      }
      recordUnquotedTokenChar(ch);
      if (/[;&|]/.test(ch)) {
        subAtWordStart = true;
        frame.atCmdStart = true;
      } else if (
        ch === "{" &&
        subAtWordStart &&
        frame.atCmdStart &&
        (i + 1 >= rawLine.length || /[\s#]/.test(rawLine[i + 1]!))
      ) {
        const topCase = frame.caseStack[frame.caseStack.length - 1];
        if (topCase && topCase.phase === "body-brace") {
          topCase.braceDepth += 1;
        }
        subAtWordStart = true;
        frame.atCmdStart = true;
      } else if (ch === "}" && subAtWordStart) {
        const topCase = frame.caseStack[frame.caseStack.length - 1];
        if (topCase && topCase.phase === "body-brace") {
          topCase.braceDepth -= 1;
          if (topCase.braceDepth === 0) {
            frame.caseStack.pop();
          }
        }
        subAtWordStart = false;
        frame.atCmdStart = false;
      } else if (/\s/.test(ch)) {
        subAtWordStart = true;
      } else {
        subAtWordStart = false;
        frame.atCmdStart = false;
      }
      continue;
    }

    // 3. Top-level quoted string
    if (quote === "'") {
      if (ch === "'") {
        quote = null;
        out += ch;
      }
      atWordStart = false;
      continue;
    }
    if (quote === "$'") {
      if (ch === "\\") {
        i += 1;
        atWordStart = false;
        continue;
      }
      if (ch === "'") {
        quote = null;
        out += ch;
      }
      atWordStart = false;
      continue;
    }
    if (quote === '"') {
      if (ch === "\\") {
        i += 1;
        atWordStart = false;
        continue;
      }
      if (ch === "$" && rawLine[i + 1] === "(" && rawLine[i + 2] === "(") {
        arithStack.push(0);
        i += 2;
        atWordStart = false;
        continue;
      }
      if (ch === "$" && rawLine[i + 1] === "(") {
        subshells.push({
          quote: null,
          parenDepth: 1,
          caseStack: [],
          atCmdStart: true,
          paramBraceDepth: 0,
          continuedFromBackslash: false,
        });
        i += 1;
        atWordStart = false;
        subAtWordStart = true;
        continue;
      }
      if (ch === '"') {
        quote = null;
        out += ch;
      }
      atWordStart = false;
      continue;
    }

    // 4. Top-level unquoted shell code
    if (ch === "\\") {
      i += 1;
      out += "x";
      recordUnquotedTokenChar("x");
      atWordStart = false;
      continue;
    }
    if (ch === "$" && rawLine[i + 1] === "'") {
      quote = "$'";
      out += "$'";
      recordUnquotedTokenChar("x");
      i += 1;
      atWordStart = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      recordUnquotedTokenChar("x");
      atWordStart = false;
      continue;
    }
    if (ch === "#" && atWordStart) {
      break;
    }
    if (ch === "$" && rawLine[i + 1] === "(" && rawLine[i + 2] === "(") {
      arithStack.push(0);
      out += "$(( ";
      recordUnquotedTokenChar("x");
      i += 2;
      atWordStart = false;
      continue;
    }
    if (ch === "$" && rawLine[i + 1] === "(") {
      subshells.push({
        quote: null,
        parenDepth: 1,
        caseStack: [],
        atCmdStart: true,
        paramBraceDepth: 0,
        continuedFromBackslash: false,
      });
      out += "$()";
      recordUnquotedTokenChar("x");
      i += 1;
      atWordStart = false;
      subAtWordStart = true;
      continue;
    }
    if (state.arrayDepth > 0) {
      if (ch === "(") {
        state.arrayDepth += 1;
        out += ch;
        recordUnquotedTokenChar("(");
        atWordStart = true;
        continue;
      }
      if (ch === ")") {
        state.arrayDepth -= 1;
        out += ch;
        recordUnquotedTokenChar(")");
        atWordStart = false;
        continue;
      }
    } else if (ch === "=" && rawLine[i + 1] === "(" && rawLine[i + 2] !== "(") {
      state.arrayDepth = 1;
      out += "=(";
      recordUnquotedTokenChar("(");
      i += 1;
      atWordStart = true;
      continue;
    }
    if (ch === "(" && rawLine[i + 1] === "(") {
      arithStack.push(0);
      out += "(( ";
      recordUnquotedTokenChar("x");
      i += 1;
      atWordStart = false;
      continue;
    }
    if ((ch === "<" || ch === ">") && rawLine[i + 1] === "(") {
      subshells.push({
        quote: null,
        parenDepth: 1,
        caseStack: [],
        atCmdStart: true,
        paramBraceDepth: 0,
        continuedFromBackslash: false,
      });
      out += `${ch}()`;
      recordUnquotedTokenChar("x");
      i += 1;
      atWordStart = false;
      subAtWordStart = true;
      continue;
    }
    if (ch === "<" && rawLine[i + 1] === "<") {
      recordUnquotedTokenChar("x");
      if (rawLine[i + 2] === "<") {
        out += "<<<";
        i += 2;
        atWordStart = false;
        continue;
      }
      const parsed = parseHeredocDelimiter(rawLine, i + 2);
      if (parsed) {
        detected.push(parsed.state);
        out += rawLine.slice(i, parsed.endIndex);
        i = parsed.endIndex - 1;
      } else {
        out += "<<";
        i += 1;
      }
      atWordStart = false;
      continue;
    }
    out += ch;
    recordUnquotedTokenChar(ch);
    atWordStart = /[\s;&|]/.test(ch);
  }

  state.quote = quote;
  const endsWithContinuationOp =
    !isInsideQuotedString(state) &&
    state.arithStack.length === 0 &&
    state.arrayDepth === 0 &&
    ((lastNonSpace2 === "&" && lastNonSpace1 === "&") ||
      (lastNonSpace2 === "|" && lastNonSpace1 === "|") ||
      (lastNonSpace1 === "|" && lastNonSpace2 !== ";"));
  return { controlFlow: out.trim(), heredocs: detected, endsWithContinuationOp };
}

/**
 * Detect all here-document openers (`<<EOF`, `<<'EOF'`, `<<"EOF"`, `<<-EOF`,
 * `<<''`, `<<B!`, including chained `cat <<A <<B` and inside `"$(...)"`) while
 * advancing quote/subshell/arithmetic state on `state` across physical lines.
 */
export function detectHeredocOpeners(rawLine: string, state: ConditionalState): HeredocState[] {
  return scanShellLine(rawLine, state).heredocs;
}
