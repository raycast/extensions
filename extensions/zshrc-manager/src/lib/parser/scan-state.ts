/**
 * Shared state types and helpers for line-by-line zsh scanning and
 * conditional branch tracking.
 */

export interface FileGuardSpec {
  flag: string;
  operand: string;
}

export interface ConditionalFrame {
  kind: "if" | "case";
  id: number;
  branch: number;
  /** For `if` frames: true while scanning the condition command list before `then`. */
  inCondition?: boolean;
  /** For `case` frames: true once `;|` or `;&` fallthrough makes later arms non-exclusive. */
  nonExclusive?: boolean;
  /** For `if` frames: file existence/readability guards active on the current positive branch (cleared on `else`). */
  fileGuards?: FileGuardSpec[] | undefined;
}

export interface HeredocState {
  delimiter: string;
  stripTabs: boolean;
}

export interface CaseFrame {
  parenDepth: number;
  phase: "word" | "body-in" | "body-brace";
  braceDepth: number;
}

export interface SubshellFrame {
  quote: '"' | "'" | "$'" | null;
  parenDepth: number;
  /** Open `case ... in ... esac` and `case ... { ... }` frames inside this subshell. */
  caseStack: CaseFrame[];
  /** Whether the next unquoted word in this subshell is in command position (for `case`/`esac`). */
  atCmdStart: boolean;
  /** Nesting depth of unquoted `${...}` parameter expansions inside this subshell. */
  paramBraceDepth: number;
  /** True when the previous physical line ended with an unescaped trailing `\`. */
  continuedFromBackslash: boolean;
}

/** Mutable conditional-tracking state that can be threaded across sequential sections. */
export interface ConditionalState {
  stack: ConditionalFrame[];
  nextId: number;
  /** Active top-level quote carried across physical lines so multiline strings do not alter control flow. */
  quote: '"' | "'" | "$'" | null;
  /** Nested `$(...)` subshell frames opened in unquoted or double-quoted shell code, carried across physical lines. */
  subshells: SubshellFrame[];
  /** Active here-document delimiter queue (FIFO for `cat <<A <<B`) so literal body lines do not alter control flow or quotes. */
  heredocs: HeredocState[];
  /** Nested paren counts for open `(( ... ))` / `$(( ... ))` arithmetic expressions across lines. */
  arithStack: number[];
  /** Nesting depth of open top-level `VAR=( ... )` array assignments across physical lines. */
  arrayDepth: number;
}

/** Create a fresh conditional-tracking state for multi-section file scans. */
export function createConditionalState(): ConditionalState {
  return { stack: [], nextId: 0, quote: null, subshells: [], heredocs: [], arithStack: [], arrayDepth: 0 };
}

/** Returns true when `state` is currently inside a literal quoted string (not an unquoted subshell command). */
export function isInsideQuotedString(state: ConditionalState): boolean {
  if (state.subshells.length > 0) {
    return state.subshells[state.subshells.length - 1]!.quote !== null;
  }
  return state.quote !== null;
}

/**
 * Formats the active conditional stack into a branch-path string, or
 * undefined when outside any active exclusive conditional arm.
 *
 * `if`/`elif` frames still in their condition phase (before `then`) and
 * `case` frames that have seen fallthrough/retest terminators (`;|`, `;&`)
 * are excluded so non-exclusive statements are not falsely deduplicated.
 */
export function formatConditionalBranch(stack: readonly ConditionalFrame[]): string | undefined {
  const active = stack.filter((frame) => !frame.inCondition && !frame.nonExclusive);
  if (active.length === 0) return undefined;
  return active.map((frame) => `${frame.kind}-${frame.id}:${frame.branch}`).join("/");
}
