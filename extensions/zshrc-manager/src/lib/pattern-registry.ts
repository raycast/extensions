/**
 * Centralized pattern registry for zsh parsing — the single parser.
 *
 * Every surface (type views, statistics, sections, search) derives from
 * `extractEntries` / `extractDetailed` here, so counts, search results, and
 * drill-down views cannot disagree. `countAllPatterns` is a projection
 * over `extractEntries`, and the legacy `utils/parsers.ts` functions are
 * thin projections over the same output.
 *
 * Every extracted entry carries the 1-based line it was parsed from
 * (relative to the content handed in), so write paths address definitions
 * directly instead of guessing by occurrence count.
 */

import { FILE_CONSTANTS, PARSING_CONSTANTS } from "../constants";
import { matchArrayAt, tokenizeArrayBody } from "./parser/arrays";
import { updateConditionalAfterLine, updateConditionalBeforeLine } from "./parser/conditional-tracker";
import { matchAliasDeclaration, matchKeybinding, matchPathLike, withLine } from "./parser/line-matchers";
import {
  createConditionalState,
  formatConditionalBranch,
  isInsideQuotedString,
  type ConditionalState,
} from "./parser/scan-state";
import { scanShellLine } from "./parser/shell-line-scanner";
import { matchSourceDeclaration } from "./parser/source-guards";
import type { DetailedExtraction, PathLikeMatch, RegistryEntries } from "./parser/types";

export type {
  AliasMatch,
  AutoloadMatch,
  CompletionMatch,
  DetailedExtraction,
  EvalMatch,
  ExportMatch,
  FunctionMatch,
  HistoryMatch,
  KeybindingMatch,
  PathLikeMatch,
  PluginMatch,
  RegistryEntries,
  SetoptMatch,
  SourceMatch,
  ThemeMatch,
} from "./parser/types";
export { createConditionalState, type ConditionalState } from "./parser/scan-state";
export { multilineArrayInteriorLines, tokenizeArrayBody } from "./parser/arrays";
export { detectHeredocOpeners } from "./parser/shell-line-scanner";
export { isCompleteSingleLineDeclaration, nonExecutableLineNumbers } from "./parser/line-classification";

const P = PARSING_CONSTANTS.PATTERNS;

/**
 * Extract every recognized construct from content, with line positions.
 *
 * A line can legitimately surface in more than one collection —
 * `export PATH=…` is both an export and a PATH declaration, matching
 * what the Exports and PATH views have always shown.
 */
export function extractDetailed(content: string, conditionalState?: ConditionalState): DetailedExtraction {
  const matchedLines = new Set<number>();
  const skippedLongLines: number[] = [];
  const result: RegistryEntries = {
    aliases: [],
    exports: [],
    evals: [],
    setopts: [],
    plugins: [],
    functions: [],
    sources: [],
    autoloads: [],
    fpathEntries: [],
    pathEntries: [],
    themes: [],
    completions: [],
    history: [],
    keybindings: [],
  };

  const lines = content.split(/\r?\n/);
  const state = conditionalState ?? createConditionalState();

  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    if (raw === undefined) continue;
    // Skip here-document bodies (in FIFO order for chained `<<A <<B`) before
    // touching quote/conditional state or extracting entries.
    if (state.heredocs.length > 0) {
      const active = state.heredocs[0]!;
      const candidate = active.stripTabs ? raw.replace(/^\t+/, "") : raw;
      if (candidate === active.delimiter) {
        state.heredocs.shift();
      }
      continue;
    }
    if (raw.trim().length === 0) continue;
    // Skip extremely long lines to prevent ReDoS, recording them for partial-coverage reporting.
    // Also clear active fileGuards because an unparsed overlong line could contain `else`/`elif`/`fi`.
    if (raw.length > FILE_CONSTANTS.MAX_LINE_LENGTH) {
      skippedLongLines.push(index + 1);
      for (const frame of state.stack) {
        if (frame.kind === "if") {
          frame.fileGuards = undefined;
        }
      }
      continue;
    }
    const line = index + 1;
    const trimmed = raw.trim();

    // Advance quote, subshell, arithmetic, and heredoc state in one pass.
    // Lines starting inside a multiline quoted string are literal text, not
    // shell declarations.
    const startedInQuotedString = isInsideQuotedString(state);
    const scanned =
      !startedInQuotedString && trimmed.startsWith("#")
        ? { controlFlow: "", heredocs: [] }
        : scanShellLine(trimmed, state);
    const controlFlowCode = scanned.controlFlow;
    const openedHeredocs = scanned.heredocs;
    if (startedInQuotedString) {
      if (openedHeredocs.length > 0) {
        state.heredocs.push(...openedHeredocs);
      }
      continue;
    }
    updateConditionalBeforeLine(controlFlowCode, state, trimmed);
    const conditionalBranch = formatConditionalBranch(state.stack);

    try {
      // Array declarations — consumed as one declaration attributed to
      // their opening line (see `matchArrayAt`).
      const arrayScan = matchArrayAt(lines, index);
      if (arrayScan) {
        const elements = tokenizeArrayBody(arrayScan.parts);
        const type: PathLikeMatch["type"] = arrayScan.append ? "append" : "set";
        for (let consumed = index; consumed <= arrayScan.closeIndex; consumed += 1) {
          matchedLines.add(consumed + 1);
        }
        for (const element of elements) {
          if (arrayScan.variable === "plugins") {
            result.plugins.push({ name: element.trim(), line, conditionalBranch });
          } else if (arrayScan.variable === "path") {
            result.pathEntries.push({ entry: element.trim(), type, line, conditionalBranch });
          } else {
            result.fpathEntries.push({ entry: element.trim(), type, line, conditionalBranch });
          }
        }
        index = arrayScan.closeIndex;
        continue;
      }

      const aliasMatch = matchAliasDeclaration(raw);
      if (aliasMatch) {
        result.aliases.push({ name: aliasMatch.name, command: aliasMatch.command, line, conditionalBranch });
        continue;
      }

      // Exports and PATH/FPATH declarations are not exclusive: fall through.
      let m = raw.match(P.EXPORT);
      if (m?.[1] && m[2]) {
        result.exports.push({ variable: m[1], value: m[2], line, conditionalBranch });
      }

      const pathMatches = matchPathLike(raw, "PATH");
      if (pathMatches) {
        result.pathEntries.push(...withLine(pathMatches, line).map((e) => ({ ...e, conditionalBranch })));
      }
      const fpathMatches = matchPathLike(raw, "FPATH");
      if (fpathMatches) {
        result.fpathEntries.push(...withLine(fpathMatches, line).map((e) => ({ ...e, conditionalBranch })));
      }
      if (m || pathMatches || fpathMatches) {
        continue;
      }

      m = raw.match(P.EVAL);
      if (m?.[1]) {
        result.evals.push({ command: m[1], line, conditionalBranch });
        continue;
      }

      m = raw.match(P.SETOPT);
      if (m?.[1]) {
        result.setopts.push({ option: m[1], line, conditionalBranch });
        continue;
      }

      m = raw.match(P.FUNCTION);
      const fnName = m?.[1] || m?.[2];
      if (fnName) {
        result.functions.push({ name: fnName, line, conditionalBranch });
        continue;
      }

      const sourceMatch = matchSourceDeclaration(raw, state.stack);
      if (sourceMatch) {
        result.sources.push({
          path: sourceMatch.path,
          line,
          conditionalBranch,
          ...(sourceMatch.guarded ? { guarded: true } : {}),
        });
        continue;
      }

      m = raw.match(P.AUTOLOAD);
      if (m?.[1]) {
        result.autoloads.push({ function: m[1], line, conditionalBranch });
        continue;
      }

      m = raw.match(P.THEME);
      if (m?.[1]) {
        result.themes.push({ name: m[1], line, conditionalBranch });
        continue;
      }

      m = raw.match(P.COMPLETION);
      if (m) {
        result.completions.push({ command: "compinit", line, conditionalBranch });
        continue;
      }

      m = raw.match(P.HISTORY);
      if (m?.[1]) {
        const variable = raw.match(/^(?:\s*)(HIST[A-Z_]*)\s*=/)?.[1] || "HIST";
        result.history.push({ variable, value: m[1], line, conditionalBranch });
        continue;
      }

      const keybinding = matchKeybinding(raw);
      if (keybinding) {
        result.keybindings.push({ ...keybinding, line, conditionalBranch });
        continue;
      }
    } finally {
      updateConditionalAfterLine(controlFlowCode, state);
      if (openedHeredocs.length > 0) {
        state.heredocs.push(...openedHeredocs);
      }
    }
  }

  // Every entry's own line is a recognized line; multi-line array
  // body/close lines were added when they were consumed above.
  for (const collection of Object.values(result)) {
    for (const entry of collection) {
      matchedLines.add(entry.line);
    }
  }

  return { entries: result, matchedLines, skippedLongLines };
}

/** Extract every recognized construct from content, with line positions. */
export function extractEntries(content: string, conditionalState?: ConditionalState): RegistryEntries {
  return extractDetailed(content, conditionalState).entries;
}

/**
 * Counts non-empty lines the registry did not recognize — the "Other"
 * count. Lines are the unit here (unlike the per-entry type counts), so
 * a recognized multi-line array contributes nothing to Other, however
 * many elements or physical lines it spans.
 */
export function countUnrecognizedLines(content: string): number {
  const { matchedLines } = extractDetailed(content);
  const lines = content.split(/\r?\n/);
  let unrecognized = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    if (!raw || raw.trim().length === 0) continue;
    if (!matchedLines.has(index + 1)) {
      unrecognized += 1;
    }
  }
  return unrecognized;
}

/**
 * Count all pattern matches in content.
 *
 * A projection over `extractEntries`, so any count shown anywhere equals
 * the number of entries the corresponding view lists.
 */
export function countAllPatterns(content: string) {
  const entries = extractEntries(content);
  return {
    aliases: entries.aliases.length,
    exports: entries.exports.length,
    evals: entries.evals.length,
    setopts: entries.setopts.length,
    plugins: entries.plugins.length,
    functions: entries.functions.length,
    sources: entries.sources.length,
    autoloads: entries.autoloads.length,
    fpaths: entries.fpathEntries.length,
    paths: entries.pathEntries.length,
    themes: entries.themes.length,
    completions: entries.completions.length,
    history: entries.history.length,
    keybindings: entries.keybindings.length,
  };
}
