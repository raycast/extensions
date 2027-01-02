/**
 * Shell `if`/`elif`/`else`/`fi` and `case`/`esac` conditional stack transitions.
 */

import type { ConditionalState } from "./scan-state";
import { extractFileGuards } from "./source-guards";

/**
 * Updates conditional stack BEFORE extracting declarations on a line:
 * handles `if`, `then`, `elif`, `else`, `fi`, `case ... in`, leading `;;`,
 * and `esac`. Single-line `if ...; fi`, `case ...; esac`, and zsh brace-style
 * `if ... {` do not push onto the stack.
 */
export function updateConditionalBeforeLine(code: string, state: ConditionalState, rawTrimmed: string): void {
  if (code.length === 0) return;
  const { stack } = state;

  // Leading `;;` sharing the next pattern's line (e.g. `;; linux*)` or `;; esac`)
  if (code.startsWith(";;")) {
    const rest = code.slice(2).trim();
    if (/^esac(?:\s|;|$)/.test(rest)) {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i]!.kind === "case") {
          stack.splice(i, 1);
          return;
        }
      }
      return;
    }
    if (rest.length > 0) {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i]!.kind === "case") {
          stack[i]!.branch += 1;
          return;
        }
      }
      return;
    }
  }

  if (/^fi(?:\s|;|$)/.test(code)) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i]!.kind === "if") {
        stack.splice(i, 1);
        return;
      }
    }
    return;
  }

  if (/^esac(?:\s|;|$)/.test(code)) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i]!.kind === "case") {
        stack.splice(i, 1);
        return;
      }
    }
    return;
  }

  if (/^then(?:\s|;|$)/.test(code)) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i]!.kind === "if") {
        stack[i]!.inCondition = false;
        return;
      }
    }
    return;
  }

  if (/^elif(?:\s|;)/.test(code)) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i]!.kind === "if") {
        stack[i]!.branch += 1;
        stack[i]!.inCondition = !/(?:^|;\s*)then(?:\s|;|$)/.test(code);
        stack[i]!.fileGuards = extractFileGuards(rawTrimmed);
        return;
      }
    }
    return;
  }

  if (/^else(?:\s|;|$)/.test(code)) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i]!.kind === "if") {
        stack[i]!.branch += 1;
        stack[i]!.inCondition = false;
        stack[i]!.fileGuards = undefined;
        return;
      }
    }
    return;
  }

  // If we are still inside a multiline `if`/`elif` condition (before `then`),
  // any subsequent condition command (including nested `if`, `case`, or a plain
  // command) overrides the previous line's exit status, so clear earlier fileGuards.
  const top = stack[stack.length - 1];
  if (top && top.kind === "if" && top.inCondition) {
    top.fileGuards = undefined;
  }

  if (/^if(?:\s|\[)/.test(code)) {
    const hasThen = /(?:^|;\s*)then(?:\s|;|$)/.test(code);
    const isBraceIf = !hasThen && /(?:^|\s)\{(?:\s|$)/.test(code);
    // Skip single-line `if ...; fi` and zsh short brace-style `if ... { ...`
    // (both multi-line and single-line `if [[ -n $X ]] { cmd }` close with `}`).
    if (!/(?:^|;\s*)fi(?:\s|;|$)/.test(code) && !isBraceIf) {
      state.nextId += 1;
      stack.push({
        kind: "if",
        id: state.nextId,
        branch: 0,
        inCondition: !hasThen,
        fileGuards: extractFileGuards(rawTrimmed),
      });
    }
    return;
  }

  if (/^case\s+.+\bin(?:\s|;|$)/.test(code)) {
    if (!/(?:^|;\s*)esac(?:\s|;|$)/.test(code)) {
      state.nextId += 1;
      stack.push({ kind: "case", id: state.nextId, branch: 0 });
    }
    return;
  }
}

/**
 * Updates conditional stack AFTER extracting declarations on a line:
 * - pops an enclosing `case` or `if` frame only for an unmatched inline `; esac`
 *   or `; fi` (so a self-contained mid-line `if ...; then ...; fi ;;` neither
 *   closes an outer `if` nor suppresses the trailing `;;`)
 * - marks the active `case` frame non-exclusive on `;|` or `;&` fallthrough
 * - advances the active `case` arm on trailing `;;`
 */
export function updateConditionalAfterLine(code: string, state: ConditionalState): void {
  if (code.length === 0) return;

  // Count unmatched inline `esac` closers (ignoring lines starting with `esac`,
  // which were already popped in `updateConditionalBeforeLine`, and lines whose
  // `case ... in` opener balanced its own `esac`).
  if (!/^esac(?:\s|;|$)/.test(code) && !/^;;\s*esac(?:\s|;|$)/.test(code)) {
    const caseOpeners = (code.match(/(?:^|[\s;|&])case\s+[^;]*\bin(?:\s|;|$)/g) ?? []).length;
    const caseClosers = (code.match(/;\s*esac(?:\s|;|$)/g) ?? []).length;
    const unmatchedCaseClosers = Math.max(0, caseClosers - caseOpeners);
    for (let c = 0; c < unmatchedCaseClosers; c += 1) {
      for (let i = state.stack.length - 1; i >= 0; i -= 1) {
        if (state.stack[i]!.kind === "case") {
          state.stack.splice(i, 1);
          break;
        }
      }
    }
  }

  // Count unmatched inline `fi` closers (so `linux*) if ...; then ...; fi ;;`
  // has 1 opener and 1 closer -> 0 unmatched closers).
  if (!/^fi(?:\s|;|$)/.test(code)) {
    const ifOpeners = (code.match(/(?:^|[\s;|&)])if(?:\s|\[)/g) ?? []).length;
    const ifClosers = (code.match(/;\s*fi(?:\s|;|$)/g) ?? []).length;
    const unmatchedIfClosers = Math.max(0, ifClosers - ifOpeners);
    for (let c = 0; c < unmatchedIfClosers; c += 1) {
      for (let i = state.stack.length - 1; i >= 0; i -= 1) {
        if (state.stack[i]!.kind === "if") {
          state.stack.splice(i, 1);
          break;
        }
      }
    }
  }

  // Zsh fallthrough (`;&`) or pattern-retest (`;|`) terminators mean later
  // arms in this `case` can execute alongside earlier ones — stop inferring
  // mutual exclusion for this `case` frame.
  if (/(?:;\||;&)\s*$/.test(code)) {
    for (let i = state.stack.length - 1; i >= 0; i -= 1) {
      if (state.stack[i]!.kind === "case") {
        state.stack[i]!.nonExclusive = true;
        return;
      }
    }
    return;
  }

  if (/;;\s*$/.test(code) && !/^;;\s*\S/.test(code)) {
    for (let i = state.stack.length - 1; i >= 0; i -= 1) {
      if (state.stack[i]!.kind === "case") {
        state.stack[i]!.branch += 1;
        return;
      }
    }
  }
}
