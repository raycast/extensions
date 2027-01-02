/**
 * Validation utilities for zshrc content
 *
 * Provides functions to detect duplicates and broken source paths.
 */

import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { expandUserPath } from "../lib/resolve";

/**
 * Result of duplicate detection
 */
export interface DuplicateResult {
  /** Items that appear multiple times */
  duplicates: Array<{
    name: string;
    count: number;
    sections: string[];
  }>;
  /** Total number of duplicates found */
  totalDuplicates: number;
}

/**
 * Result of broken source detection
 */
export interface BrokenSourceResult {
  /** Source paths that don't exist */
  brokenSources: Array<{
    path: string;
    section: string;
    expandedPath: string;
  }>;
  /** Total number of broken sources found */
  totalBroken: number;
}

/**
 * Returns true when two conditional branch paths (e.g. `"s0:if-1:0"` and
 * `"s0:if-1:1"`, or nested `"s0:if-1:0/if-2:0"` and `"s0:if-1:1"`) share a
 * conditional ancestor with different branch indices — proving the two lines
 * cannot both execute in the same shell run.
 */
export function areMutuallyExclusiveBranches(branchA?: string, branchB?: string): boolean {
  if (!branchA || !branchB) {
    return false;
  }
  const framesA = branchA.split("/");
  const framesB = branchB.split("/");
  const sharedDepth = Math.min(framesA.length, framesB.length);
  for (let i = 0; i < sharedDepth; i += 1) {
    const segA = framesA[i]!;
    const segB = framesB[i]!;
    const lastColonA = segA.lastIndexOf(":");
    const lastColonB = segB.lastIndexOf(":");
    if (lastColonA === -1 || lastColonB === -1) {
      return false;
    }
    const idA = segA.slice(0, lastColonA);
    const idB = segB.slice(0, lastColonB);
    if (idA !== idB) {
      return false;
    }
    if (segA.slice(lastColonA + 1) !== segB.slice(lastColonB + 1)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true when an export's right-hand side references its own variable
 * (e.g. `export PATH="$HOME/bin:$PATH"` or `export PATH="${PATH}:/opt/bin"`),
 * indicating an additive update rather than an unconditional overwrite.
 *
 * Single-quoted values (e.g. `'$PATH:/foo'`) do not expand variables in zsh
 * and therefore return false.
 */
export function isSelfReferentialExport(variable: string, value: string): boolean {
  // Leading whitespace after `=` (e.g. `export EDITOR= VISUAL="$EDITOR"`) means
  // this variable is assigned the empty string and anything after the space is
  // a sibling assignment, never part of this variable's value.
  if (value.length === 0 || /^\s/.test(value)) {
    return false;
  }
  const trimmed = value.trimEnd();
  if (trimmed.length === 0) {
    return false;
  }

  const escaped = variable.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Match value-preserving self-references (`$VAR`, `${VAR}`, `${VAR:-...}`,
  // `${VAR-...}`, `${VAR:=...}`, `${VAR:?...}`, `${VAR#...}`, `${VAR%...}`,
  // `${VAR/...}`) while excluding `${VAR:+alt}` / `${VAR+alt}` which replace
  // the previous value instead of retaining it.
  const selfRefAt = new RegExp(`^\\$(?:${escaped}(?![A-Za-z0-9_])|\\{${escaped}(?:\\}|:[-?=][^}]*|[-?=#/%][^}]*))`);

  let quote: '"' | "'" | "$'" | null = null;
  // Stack of active `$(...)` command substitutions, each with its own quote
  // context and inner paren depth so `$(printf '(') OTHER="$VAR"` never leaks
  // quotes or parens past the closing `)`.
  const subStack: Array<{ quote: '"' | "'" | "$'" | null; innerParens: number }> = [];
  let subBraceDepth = 0;
  let inBacktick = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!;
    const activeSub = subStack[subStack.length - 1];

    if (activeSub) {
      if (activeSub.quote === "'") {
        if (ch === "'") activeSub.quote = null;
        continue;
      }
      if (activeSub.quote === "$'") {
        if (ch === "\\") {
          i += 1;
          continue;
        }
        if (ch === "'") activeSub.quote = null;
        continue;
      }
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === "$" && trimmed[i + 1] === "(") {
        subStack.push({ quote: null, innerParens: 0 });
        i += 1;
        continue;
      }
      if (activeSub.quote === '"') {
        if (ch === '"') {
          activeSub.quote = null;
          continue;
        }
        if (ch === "$" && selfRefAt.test(trimmed.slice(i))) {
          return true;
        }
        continue;
      }
      if (ch === "$" && trimmed[i + 1] === "'") {
        activeSub.quote = "$'";
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        activeSub.quote = ch;
        continue;
      }
      if (ch === "(") {
        activeSub.innerParens += 1;
        continue;
      }
      if (ch === ")") {
        if (activeSub.innerParens > 0) {
          activeSub.innerParens -= 1;
        } else {
          subStack.pop();
        }
        continue;
      }
      if (ch === "$" && selfRefAt.test(trimmed.slice(i))) {
        return true;
      }
      continue;
    }

    if (quote === "'") {
      if (ch === "'") {
        quote = null;
      }
      continue;
    }
    if (quote === "$'") {
      // ANSI-C quoting `$'...'`: backslash escapes the next character (e.g. `\'`)
      // and never expands variables.
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === "'") {
        quote = null;
      }
      continue;
    }
    if (ch === "\\") {
      // Escaped character (e.g. `\$PATH` or `\ `) is literal, never an expansion or boundary
      i += 1;
      continue;
    }
    if (ch === "$" && trimmed[i + 1] === "(") {
      subStack.push({ quote: null, innerParens: 0 });
      i += 1;
      continue;
    }
    if (ch === "`") {
      inBacktick = !inBacktick;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') {
        quote = null;
        continue;
      }
      if (ch === "$" && selfRefAt.test(trimmed.slice(i))) {
        return true;
      }
      continue;
    }
    if (ch === "$" && trimmed[i + 1] === "'") {
      quote = "$'";
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    // Unquoted `#` after whitespace (or at start) begins a comment — ignore rest of line
    if (ch === "#" && (i === 0 || /\s/.test(trimmed[i - 1]!))) {
      break;
    }
    // Stop at unquoted whitespace or command separators outside quotes, `$(...)`,
    // `${...}`, and backticks so sibling assignments (`export EDITOR=nvim VISUAL="$EDITOR"`)
    // and chained commands (`export EDITOR=nvim; export VISUAL="$EDITOR"`) are
    // never read as part of this variable's value.
    if (subBraceDepth === 0 && !inBacktick && (ch === ";" || ch === "&" || ch === "|" || /\s/.test(ch))) {
      break;
    }
    if (ch === "$" && selfRefAt.test(trimmed.slice(i))) {
      return true;
    }
    if (ch === "$" && trimmed[i + 1] === "{") {
      subBraceDepth += 1;
      i += 1;
      continue;
    }
    if (ch === "}" && subBraceDepth > 0) {
      subBraceDepth -= 1;
      continue;
    }
  }

  return false;
}

/**
 * Detects duplicate aliases or exports in the zshrc content.
 *
 * When entries carry `conditionalBranch`, pairs that live in proven mutually
 * exclusive branches of the same conditional (`if`/`elif`/`else`/`case`) are
 * not treated as conflicts, while duplicates within the same branch or across
 * independent conditionals are still flagged.
 *
 * @param items Array of items with name/variable and section properties
 * @param keyField The field to check for duplicates ('name' for aliases, 'variable' for exports)
 * @returns DuplicateResult with information about duplicates found
 */
export function detectDuplicates<T extends { section?: string; conditionalBranch?: string | undefined }>(
  items: T[],
  keyField: keyof T,
): DuplicateResult {
  const groupMap = new Map<string, T[]>();

  for (const item of items) {
    const key = String(item[keyField]);
    const list = groupMap.get(key) ?? [];
    list.push(item);
    groupMap.set(key, list);
  }

  const duplicates: DuplicateResult["duplicates"] = [];

  for (const [name, group] of groupMap.entries()) {
    if (group.length <= 1) continue;

    // Collect every entry that conflicts with at least one other entry in the
    // group (i.e. NOT mutually exclusive with it).
    const conflicting = group.filter((item, idx) =>
      group.some(
        (other, otherIdx) =>
          idx !== otherIdx && !areMutuallyExclusiveBranches(item.conditionalBranch, other.conditionalBranch),
      ),
    );

    if (conflicting.length > 1) {
      const sections = Array.from(new Set(conflicting.map((item) => item.section || "Unknown")));
      duplicates.push({
        name,
        count: conflicting.length,
        sections,
      });
    }
  }

  return {
    duplicates,
    totalDuplicates: duplicates.reduce((sum, d) => sum + d.count - 1, 0),
  };
}

/**
 * Identifies the exact export entries that participate in an overwrite conflict.
 *
 * Additive self-referential updates (such as repeated `export PATH="...:$PATH"`
 * or `export FPATH="...:$FPATH"`) after an initial definition do not overwrite
 * prior values, while an unconditional reset (e.g. `export PATH="/only/this"`)
 * conflicts with reachable prior entries. Entries in mutually exclusive
 * conditional branches never conflict with each other.
 */
export function findConflictingExports<
  T extends { variable: string; value: string; section?: string; conditionalBranch?: string | undefined },
>(items: readonly T[]): Set<T> {
  const groupMap = new Map<string, T[]>();

  for (const item of items) {
    const list = groupMap.get(item.variable) ?? [];
    list.push(item);
    groupMap.set(item.variable, list);
  }

  const allConflicting = new Set<T>();

  for (const group of groupMap.values()) {
    if (group.length <= 1) continue;

    const activePrior: T[] = [];
    for (const item of group) {
      const reachablePriors = activePrior.filter(
        (prior) => !areMutuallyExclusiveBranches(prior.conditionalBranch, item.conditionalBranch),
      );
      if (reachablePriors.length > 0 && !isSelfReferentialExport(item.variable, item.value)) {
        for (const prior of reachablePriors) {
          allConflicting.add(prior);
        }
        allConflicting.add(item);
      }
      activePrior.push(item);
    }
  }

  return allConflicting;
}

/**
 * Detects duplicate exports that overwrite an earlier value.
 */
export function detectDuplicateExports<
  T extends { variable: string; value: string; section?: string; conditionalBranch?: string | undefined },
>(items: readonly T[]): DuplicateResult {
  const conflictingSet = findConflictingExports(items);
  const byVar = new Map<string, T[]>();

  for (const item of conflictingSet) {
    const list = byVar.get(item.variable) ?? [];
    list.push(item);
    byVar.set(item.variable, list);
  }

  const duplicates: DuplicateResult["duplicates"] = [];
  for (const [name, list] of byVar.entries()) {
    if (list.length > 1) {
      const sections = Array.from(new Set(list.map((item) => item.section || "Unknown")));
      duplicates.push({
        name,
        count: list.length,
        sections,
      });
    }
  }

  return {
    duplicates,
    totalDuplicates: duplicates.reduce((sum, d) => sum + d.count - 1, 0),
  };
}

/**
 * Checks if a source path exists and is accessible using the shared
 * quote-aware zsh path expander (`expandUserPath`).
 *
 * Paths that cannot be statically expanded (unresolved variables, command
 * substitutions) or fail with non-absence errors (e.g. EACCES) are skipped
 * rather than reported as missing.
 *
 * @param sources Array of source entries with path and section properties
 * @param home Optional home directory override (defaults to os.homedir())
 * @returns Promise resolving to BrokenSourceResult
 */
export async function detectBrokenSources(
  sources: Array<{ path: string; section?: string }>,
  home: string = homedir(),
): Promise<BrokenSourceResult> {
  const brokenSources: BrokenSourceResult["brokenSources"] = [];

  for (const source of sources) {
    const expandedPath = expandUserPath(source.path, home);

    // Skip paths that cannot be resolved without a shell
    if (expandedPath === null) {
      continue;
    }

    try {
      await access(expandedPath, constants.R_OK);
    } catch (error) {
      // Only definitive absence (ENOENT / ENOTDIR) counts as missing — matching
      // sourceFileExists() so Sources and Health Check never disagree.
      const code = error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
      if (code === "ENOENT" || code === "ENOTDIR") {
        brokenSources.push({
          path: source.path,
          section: source.section || "Unknown",
          expandedPath,
        });
      }
    }
  }

  return {
    brokenSources,
    totalBroken: brokenSources.length,
  };
}

/**
 * Result of structural validation
 */
export interface StructuralValidationResult {
  /** Whether the content is valid */
  isValid: boolean;
  /** List of warnings (non-blocking issues) */
  warnings: string[];
  /** List of errors (blocking issues) */
  errors: string[];
}

/**
 * Validates the structural integrity of a value
 * Checks for common issues like unbalanced quotes, special characters, etc.
 *
 * @param value The value to validate
 * @returns StructuralValidationResult with any issues found
 */
export function validateStructure(value: string): StructuralValidationResult {
  const warnings: string[] = [];
  const errors: string[] = [];

  // Check for unbalanced quotes
  const singleQuotes = (value.match(/'/g) || []).length;
  const doubleQuotes = (value.match(/"/g) || []).length;
  const backticks = (value.match(/`/g) || []).length;

  if (singleQuotes % 2 !== 0) {
    warnings.push("Unbalanced single quotes detected");
  }
  if (doubleQuotes % 2 !== 0) {
    warnings.push("Unbalanced double quotes detected");
  }
  if (backticks % 2 !== 0) {
    warnings.push("Unbalanced backticks detected");
  }

  // Check for unbalanced parentheses
  const openParens = (value.match(/\(/g) || []).length;
  const closeParens = (value.match(/\)/g) || []).length;
  if (openParens !== closeParens) {
    warnings.push("Unbalanced parentheses detected");
  }

  // Check for unbalanced brackets
  const openBrackets = (value.match(/\[/g) || []).length;
  const closeBrackets = (value.match(/\]/g) || []).length;
  if (openBrackets !== closeBrackets) {
    warnings.push("Unbalanced brackets detected");
  }

  // Check for unbalanced braces
  const openBraces = (value.match(/\{/g) || []).length;
  const closeBraces = (value.match(/\}/g) || []).length;
  if (openBraces !== closeBraces) {
    warnings.push("Unbalanced braces detected");
  }

  // Check for potential issues with special characters
  if (value.includes("\\n") && !value.includes("$'")) {
    warnings.push("Contains \\n - use $'...' syntax for literal newlines");
  }

  return {
    isValid: errors.length === 0,
    warnings,
    errors,
  };
}

/**
 * Validates an alias command
 *
 * @param command The alias command to validate
 * @returns StructuralValidationResult
 */
export function validateAliasCommand(command: string): StructuralValidationResult {
  const result = validateStructure(command);

  // Additional alias-specific checks
  if (command.startsWith("alias ")) {
    result.warnings.push("Command should not start with 'alias' - just provide the command");
  }

  // Check for common dangerous patterns
  if (/rm\s+-rf?\s+[/~]/.test(command)) {
    result.warnings.push("Potentially dangerous rm command with root or home path");
  }

  return result;
}

/**
 * Validates an export value
 *
 * @param value The export value to validate
 * @returns StructuralValidationResult
 */
export function validateExportValue(value: string): StructuralValidationResult {
  const result = validateStructure(value);

  // Check for common PATH issues - count $PATH occurrences
  const pathOccurrences = (value.match(/\$PATH/g) || []).length;
  if (pathOccurrences > 1) {
    result.warnings.push("$PATH appears multiple times in value - possible duplication");
  }

  return result;
}
