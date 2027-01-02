/**
 * Advanced section detection utilities
 *
 * Provides intelligent section detection with multiple formats,
 * priority-based matching, and context-aware parsing.
 */

import { PARSING_CONSTANTS, getSectionFormatsInOrder } from "../constants";
import {
  createConditionalState,
  detectHeredocOpeners,
  multilineArrayInteriorLines,
  nonExecutableLineNumbers,
} from "./pattern-registry";

import type { SectionMarkerType } from "../types/enums";

/**
 * Represents a detected section marker
 */
export interface SectionMarker {
  /** Type of section marker */
  readonly type: SectionMarkerType;
  /** Detected section name */
  readonly name: string;
  /** Line number where marker was found */
  readonly lineNumber: number;
  /** Original line content */
  readonly originalLine: string;
  /** Priority for this marker type */
  readonly priority: number;
}

/**
 * Context for section detection
 */
export interface SectionContext {
  /** Currently active section name */
  currentSection: string | undefined;
  /** Stack of nested sections */
  sectionStack: string[];
  /** Function nesting level */
  functionLevel: number;
}

/**
 * Detects section markers in a line of zshrc content
 *
 * @param line The line to analyze
 * @param lineNumber Line number for context
 * @param context Current section context
 * @returns Detected section marker or null
 */
export function detectSectionMarker(line: string, lineNumber: number): SectionMarker | null {
  const trimmedLine = line.trim();

  // Test all section formats in priority order
  const formats = getSectionFormatsInOrder();

  for (const format of formats) {
    const match = trimmedLine.match(format.regex);
    if (match) {
      const name = match[1]?.trim() || "";
      const priority =
        PARSING_CONSTANTS.SECTION_PRIORITIES[
          format.type.toUpperCase() as keyof typeof PARSING_CONSTANTS.SECTION_PRIORITIES
        ] || 0;

      return {
        type: format.type,
        name,
        lineNumber,
        originalLine: line,
        priority,
      };
    }
  }

  return null;
}

/**
 * Updates section context based on detected marker
 *
 * @param marker Detected section marker
 * @param context Current section context
 * @returns Updated context
 */
export function updateSectionContext(marker: SectionMarker, context: SectionContext): SectionContext {
  const newContext = { ...context };

  switch (marker.type) {
    case "custom_start":
    case "dashed_start":
    case "bracketed":
    case "hash":
    case "labeled":
      newContext.currentSection = marker.name;
      newContext.sectionStack.push(marker.name);
      break;

    case "custom_end":
    case "dashed_end":
      // End current section
      newContext.sectionStack.pop();
      newContext.currentSection =
        newContext.sectionStack.length > 0 ? newContext.sectionStack[newContext.sectionStack.length - 1] : undefined;
      break;

    case "function_start":
      newContext.functionLevel++;
      // Functions can be treated as sections if they have descriptive names
      if (marker.name && isDescriptiveFunctionName(marker.name)) {
        newContext.currentSection = `Function: ${marker.name}`;
        newContext.sectionStack.push(`Function: ${marker.name}`);
      }
      break;

    case "function_end":
      newContext.functionLevel--;
      // If we're ending a function that was treated as a section
      if (newContext.functionLevel === 0 && newContext.currentSection?.startsWith("Function:")) {
        newContext.sectionStack.pop();
        newContext.currentSection =
          newContext.sectionStack.length > 0 ? newContext.sectionStack[newContext.sectionStack.length - 1] : undefined;
      }
      break;
  }

  return newContext;
}

/**
 * Checks if a function name is descriptive enough to be treated as a section
 *
 * @param functionName The function name to check
 * @returns True if the function should be treated as a section
 */
function isDescriptiveFunctionName(functionName: string): boolean {
  // Functions with descriptive names (not just single letters or common patterns)
  const descriptivePatterns = [
    /^[a-z]{3,}$/i, // At least 3 characters
    /^[a-z]+_[a-z]+$/i, // Snake case
    /^[a-z]+[A-Z][a-z]+$/i, // Camel case
    /^(setup|init|config|install|update|clean|build|deploy)/i, // Common descriptive prefixes
  ];

  return descriptivePatterns.some((pattern) => pattern.test(functionName));
}

/**
 * Analyzes zshrc content and returns section markers with context
 *
 * @param content The zshrc file content
 * @returns Array of detected section markers
 */
export function analyzeSectionMarkers(content: string): SectionMarker[] {
  const lines = content.split(/\r?\n/);
  const markers: SectionMarker[] = [];
  let context: SectionContext = {
    currentSection: undefined,
    sectionStack: [],
    functionLevel: 0,
  };

  // Lines inside a multi-line array, here-document, multiline quote, command
  // substitution, or function body are never top-level section markers.
  const { heredocLines, arrayInterior, quoteContinuationLines, subshellInteriorLines } =
    nonExecutableLineNumbers(content);
  const fnInterior = functionBodyInteriorLines(lines, arrayInterior);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    if (
      line &&
      !heredocLines.has(lineNum) &&
      !quoteContinuationLines.has(lineNum) &&
      !subshellInteriorLines.has(lineNum) &&
      !arrayInterior.has(lineNum) &&
      !fnInterior.has(lineNum)
    ) {
      const marker = detectSectionMarker(line, lineNum);

      if (marker) {
        markers.push(marker);
        context = updateSectionContext(marker, context);
      }
    }
  }

  return markers;
}

/**
 * Groups content into sections based on detected markers
 *
 * @param content The zshrc file content
 * @returns Array of logical sections
 */
export function groupContentIntoSections(content: string): Array<{
  name: string;
  startLine: number;
  endLine: number;
  content: string;
  type: SectionMarkerType;
}> {
  const lines = content.split(/\r?\n/);
  const sections: Array<{
    name: string;
    startLine: number;
    endLine: number;
    content: string;
    type: SectionMarkerType;
  }> = [];

  let currentSection: {
    name: string;
    startLine: number;
    type: SectionMarkerType;
  } | null = null;

  let context: SectionContext = {
    currentSection: undefined,
    sectionStack: [],
    functionLevel: 0,
  };

  const arrayInterior = multilineArrayInteriorLines(content);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line && !arrayInterior.has(i + 1)) {
      const marker = detectSectionMarker(line, i + 1);

      if (marker) {
        // Close previous section if exists
        if (currentSection) {
          sections.push({
            ...currentSection,
            endLine: i,
            content: lines.slice(currentSection.startLine - 1, i).join("\n"),
          });
        }

        // Start new section if it's a start marker
        if (["custom_start", "dashed_start", "bracketed", "hash", "labeled", "function_start"].includes(marker.type)) {
          currentSection = {
            name: marker.name,
            startLine: i + 1,
            type: marker.type,
          };
        } else {
          currentSection = null;
        }

        context = updateSectionContext(marker, context);
      }
    }
  }

  // Close final section if exists
  if (currentSection) {
    sections.push({
      ...currentSection,
      endLine: lines.length,
      content: lines.slice(currentSection.startLine - 1).join("\n"),
    });
  }

  return sections;
}

/**
 * Provides suggestions for improving section organization
 *
 * @param content The zshrc file content
 * @returns Array of suggestions
 */
export function suggestSectionImprovements(content: string): Array<{
  lineNumber: number;
  suggestion: string;
  priority: "low" | "medium" | "high";
}> {
  const suggestions: Array<{
    lineNumber: number;
    suggestion: string;
    priority: "low" | "medium" | "high";
  }> = [];

  const markers = analyzeSectionMarkers(content);

  // Check for unlabeled sections
  let lastSectionEnd = 0;
  for (const marker of markers) {
    if (marker.lineNumber - lastSectionEnd > 10) {
      suggestions.push({
        lineNumber: lastSectionEnd + 1,
        suggestion: `Consider adding a section header for ${marker.lineNumber - lastSectionEnd} lines of unlabeled content`,
        priority: "medium",
      });
    }
    lastSectionEnd = marker.lineNumber;
  }

  // Check for inconsistent section formats
  const formatCounts = new Map<string, number>();
  markers.forEach((marker) => {
    formatCounts.set(marker.type, (formatCounts.get(marker.type) || 0) + 1);
  });

  if (formatCounts.size > 2) {
    suggestions.push({
      lineNumber: 1,
      suggestion: "Consider using consistent section formatting throughout the file",
      priority: "low",
    });
  }

  return suggestions;
}

interface BraceScanState {
  quote: '"' | "'" | "$'" | null;
  /** True while inside a `[[ ... ]]` conditional expression where pattern `{` / `}` are literal, not block braces. */
  inDoubleBracket: boolean;
  /** Stack of nested `$(...)` contexts opened inside double quotes, each tracking its own quote and paren depth. */
  subshells: Array<{ quote: '"' | "'" | "$'" | null; parenDepth: number }>;
}

/**
 * Counts net unquoted structural brace delta (`{` minus `}`) on a single shell
 * line while carrying quote state (`"`, `'`, `$'...'`), `[[ ... ]]` conditional
 * expressions (where `{` in globs like `[[ $x == *{* ]]` is literal), and
 * nested `"$(...)"` quote contexts across physical lines.
 */
function countUnquotedBraces(line: string, state: BraceScanState): { opens: number; closes: number } {
  let opens = 0;
  let closes = 0;
  let quote = state.quote;
  let inDoubleBracket = state.inDoubleBracket;
  const { subshells } = state;
  let atWordStart = quote === null && subshells.length === 0;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (subshells.length > 0) {
      const frame = subshells[subshells.length - 1]!;
      if (frame.quote === "'") {
        if (ch === "'") frame.quote = null;
        continue;
      }
      if (frame.quote === "$'") {
        if (ch === "\\") {
          i += 1;
          continue;
        }
        if (ch === "'") frame.quote = null;
        continue;
      }
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (frame.quote === '"') {
        if (ch === "$" && line[i + 1] === "(") {
          subshells.push({ quote: null, parenDepth: 1 });
          i += 1;
          continue;
        }
        if (ch === '"') frame.quote = null;
        continue;
      }
      if (ch === "$" && line[i + 1] === "'") {
        frame.quote = "$'";
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        frame.quote = ch;
        continue;
      }
      if (ch === "(") {
        frame.parenDepth += 1;
        continue;
      }
      if (ch === ")") {
        frame.parenDepth -= 1;
        if (frame.parenDepth === 0) {
          subshells.pop();
        }
        continue;
      }
      continue;
    }

    if (quote === "'") {
      if (ch === "'") quote = null;
      atWordStart = false;
      continue;
    }
    if (quote === "$'") {
      if (ch === "\\") {
        i += 1;
        continue;
      }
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
      if (ch === "$" && line[i + 1] === "(") {
        subshells.push({ quote: null, parenDepth: 1 });
        i += 1;
        continue;
      }
      if (ch === '"') quote = null;
      atWordStart = false;
      continue;
    }
    if (ch === "#" && atWordStart) {
      break;
    }
    if (ch === "$" && line[i + 1] === "'") {
      quote = "$'";
      i += 1;
      atWordStart = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      atWordStart = false;
      continue;
    }
    if (
      !inDoubleBracket &&
      atWordStart &&
      ch === "[" &&
      line[i + 1] === "[" &&
      (i + 2 === line.length || /\s/.test(line[i + 2]!))
    ) {
      inDoubleBracket = true;
      i += 1;
      atWordStart = false;
      continue;
    }
    if (
      inDoubleBracket &&
      atWordStart &&
      ch === "]" &&
      line[i + 1] === "]" &&
      (i + 2 === line.length || /[\s;&|]/.test(line[i + 2]!))
    ) {
      inDoubleBracket = false;
      i += 1;
      atWordStart = false;
      continue;
    }
    if (!inDoubleBracket) {
      if (ch === "{") opens += 1;
      else if (ch === "}") closes += 1;
    }
    atWordStart = /[\s;&|]/.test(ch);
  }
  state.quote = quote;
  state.inDoubleBracket = inDoubleBracket;
  return { opens, closes };
}

/**
 * Returns the set of 1-based line numbers that lie inside balanced shell
 * function bodies so comment lines inside a function (e.g. `## Inner`) never
 * register as top-level section headers across parsing, viewing, or writing.
 *
 * Lines belonging to an unterminated function (e.g. unbalanced `{` inside a
 * glob pattern like `[[ $x == *{* ]]`) are discarded at EOF so later top-level
 * sections remain visible.
 */
export function functionBodyInteriorLines(lines: readonly string[], arrayInterior: ReadonlySet<number>): Set<number> {
  const interior = new Set<number>();
  let pendingLines: number[] = [];
  let depth = 0;
  const quoteState: BraceScanState = { quote: null, inDoubleBracket: false, subshells: [] };
  const heredocState = createConditionalState();
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const lineNum = i + 1;
    // Skip here-document bodies (including chained `cat <<A <<B`) so apostrophes
    // or `}` inside heredocs never corrupt quote or brace depth tracking before or inside functions.
    if (heredocState.heredocs.length > 0) {
      if (depth > 0) pendingLines.push(lineNum);
      const active = heredocState.heredocs[0]!;
      const candidate = active.stripTabs ? line.replace(/^\t+/, "") : line;
      if (candidate === active.delimiter) {
        heredocState.heredocs.shift();
      }
      continue;
    }
    if (arrayInterior.has(lineNum)) {
      if (depth > 0) pendingLines.push(lineNum);
      continue;
    }
    const startedInQuote = quoteState.quote !== null || quoteState.subshells.length > 0;
    if (depth === 0) {
      if (!startedInQuote && PARSING_CONSTANTS.PATTERNS.FUNCTION.test(line)) {
        const { opens, closes } = countUnquotedBraces(line, quoteState);
        depth = Math.max(0, opens - closes);
        pendingLines = [];
      } else {
        countUnquotedBraces(line, quoteState);
      }
    } else {
      pendingLines.push(lineNum);
      const { opens, closes } = countUnquotedBraces(line, quoteState);
      depth = Math.max(0, depth + opens - closes);
      if (depth === 0) {
        for (const fnLine of pendingLines) {
          interior.add(fnLine);
        }
        pendingLines = [];
      }
    }
    const opened = detectHeredocOpeners(line.trim(), heredocState);
    if (opened.length > 0) heredocState.heredocs.push(...opened);
  }
  return interior;
}

/**
 * Finds the end line of a section by its label
 *
 * Uses all supported section formats to find a section and returns
 * the line number where the section ends (before the next section starts).
 *
 * @param content The zshrc file content
 * @param sectionLabel The label of the section to find
 * @returns Object with startLine, endLine, and endIndex, or null if not found
 */
export function findSectionBounds(
  content: string,
  sectionLabel: string,
): {
  startLine: number;
  endLine: number;
  endIndex: number;
} | null {
  const lines = content.split(/\r?\n/);
  let sectionStartLine: number | null = null;
  let sectionEndLine: number | null = null;
  const { heredocLines, arrayInterior, quoteContinuationLines, subshellInteriorLines } =
    nonExecutableLineNumbers(content);
  const fnInterior = functionBodyInteriorLines(lines, arrayInterior);

  // Find the section start
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    if (
      !line ||
      heredocLines.has(lineNum) ||
      quoteContinuationLines.has(lineNum) ||
      subshellInteriorLines.has(lineNum) ||
      arrayInterior.has(lineNum) ||
      fnInterior.has(lineNum)
    ) {
      continue;
    }
    const marker = detectSectionMarker(line, lineNum);

    if (marker && marker.name === sectionLabel) {
      // Found the section start (ignore function_start so a shell function
      // sharing a section name never redirects insertion into its body).
      if (["custom_start", "dashed_start", "bracketed", "hash", "labeled"].includes(marker.type)) {
        sectionStartLine = lineNum;
        break;
      }
    }
  }

  if (sectionStartLine === null) {
    return null;
  }

  // Find the section end (next section start or end marker)
  for (let i = sectionStartLine; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    if (
      !line ||
      heredocLines.has(lineNum) ||
      quoteContinuationLines.has(lineNum) ||
      subshellInteriorLines.has(lineNum) ||
      arrayInterior.has(lineNum) ||
      fnInterior.has(lineNum)
    ) {
      continue;
    }
    const marker = detectSectionMarker(line, lineNum);

    if (marker) {
      // Check if it's an end marker for this section
      if (["custom_end", "dashed_end"].includes(marker.type)) {
        sectionEndLine = i + 1;
        break;
      }

      // End the first matching section at any subsequent section start,
      // including a duplicate section with the same label.
      if (["custom_start", "dashed_start", "bracketed", "hash", "labeled"].includes(marker.type)) {
        sectionEndLine = i; // End before the next section
        break;
      }
    }
  }

  // If no end found, section goes to end of file
  if (sectionEndLine === null) {
    sectionEndLine = lines.length;
  }

  // Calculate end index in content
  let endIndex = 0;
  for (let i = 0; i < sectionEndLine - 1; i++) {
    const line = lines[i];
    if (line) {
      endIndex += line.length + 1; // +1 for newline
    }
  }

  return {
    startLine: sectionStartLine,
    endLine: sectionEndLine,
    endIndex,
  };
}
