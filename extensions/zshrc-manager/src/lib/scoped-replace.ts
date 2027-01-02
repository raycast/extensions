/**
 * Section-scoped and exact-line, fail-closed replacement.
 *
 * Edit and delete prefer exact `(lineNumber, expectedRevision)` identity from
 * the parser so same-section duplicates act directly on the selected row and
 * external file edits abort cleanly without guessing. When exact identity is
 * stale or absent and multiple definitions exist, the result includes live
 * candidates so the UI can push a disambiguation chooser.
 *
 * Refusing with a structured reason is always safer than silently editing a
 * namesake in another section.
 */

import { computeContentRevision } from "./parse-zshrc";
import { detectSectionMarker, functionBodyInteriorLines } from "./section-detector";
import { isCompleteSingleLineDeclaration, nonExecutableLineNumbers } from "./pattern-registry";

export interface SplitLine {
  text: string;
  sep: "\r\n" | "\n" | "";
}

/** Exact physical target identity captured when an entry was loaded. */
export interface ExactTarget {
  /** Exact 1-based physical line number in the file */
  lineNumber?: number | undefined;
  /** Expected SHA-256 content revision when the item was loaded */
  expectedRevision?: string | undefined;
}

/** A live visible definition candidate returned for disambiguation. */
export interface ScopedCandidate {
  /** 1-based physical line number in the current file */
  lineNumber: number;
  /** Logical section label containing this line ("Unlabeled" outside headers) */
  section: string;
  /** Exact raw line text from the current file */
  rawLine: string;
}

/** Splits content into lines while preserving each line's exact original EOL separator. */
export function splitLinesPreservingEol(content: string): SplitLine[] {
  const result: SplitLine[] = [];
  let lineStart = 0;
  for (let i = 0; i < content.length; i += 1) {
    if (content[i] === "\r" && content[i + 1] === "\n") {
      result.push({ text: content.slice(lineStart, i), sep: "\r\n" });
      i += 1;
      lineStart = i + 1;
    } else if (content[i] === "\n") {
      result.push({ text: content.slice(lineStart, i), sep: "\n" });
      lineStart = i + 1;
    }
  }
  if (lineStart < content.length || result.length === 0) {
    result.push({ text: content.slice(lineStart), sep: "" });
  }
  return result;
}

interface SectionBounds {
  startLine: number;
  endLine: number;
}

const START_MARKERS = ["custom_start", "dashed_start", "bracketed", "hash", "labeled"];
const END_MARKERS = ["custom_end", "dashed_end"];

interface NonExecutableSets {
  heredocLines: ReadonlySet<number>;
  arrayInterior: ReadonlySet<number>;
  quoteContinuationLines: ReadonlySet<number>;
  subshellInteriorLines: ReadonlySet<number>;
  continuedLines: ReadonlySet<number>;
}

function isNonExecutableLine(lineNum: number, nonExec: NonExecutableSets): boolean {
  return (
    nonExec.heredocLines.has(lineNum) ||
    nonExec.arrayInterior.has(lineNum) ||
    nonExec.quoteContinuationLines.has(lineNum)
  );
}

function isNonSectionMarkerLine(lineNum: number, nonExec: NonExecutableSets): boolean {
  return isNonExecutableLine(lineNum, nonExec) || nonExec.subshellInteriorLines.has(lineNum);
}

/**
 * Resolves the section label for every 1-based line in the file using the same
 * boundary semantics as `toLogicalSections`.
 */
function mapLinesToSections(lines: readonly string[], nonExec: NonExecutableSets): string[] {
  const fnInterior = functionBodyInteriorLines(lines, nonExec.arrayInterior);
  const labels: string[] = Array.from({ length: lines.length }, () => "Unlabeled");
  let currentLabel = "Unlabeled";

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? "";
    const lineNum = i + 1;
    labels[i] = currentLabel;
    if (!raw || isNonSectionMarkerLine(lineNum, nonExec) || fnInterior.has(lineNum)) {
      continue;
    }
    const marker = detectSectionMarker(raw, lineNum);
    if (!marker) continue;

    if (END_MARKERS.includes(marker.type)) {
      currentLabel = "Unlabeled";
    } else if (START_MARKERS.includes(marker.type)) {
      currentLabel = marker.name.trim() || "Unlabeled";
    }
  }

  return labels;
}

/**
 * Resolves the nth (0-based) section carrying `label`, using the same
 * boundary semantics as the parser (`toLogicalSections`): every start
 * marker begins a new section — including one repeating the same label —
 * and content excludes the marker lines.
 */
function findSectionInstanceBounds(
  lines: readonly string[],
  nonExec: NonExecutableSets,
  label: string,
  n: number,
): SectionBounds | null {
  let instance = -1;
  let currentLabel: string | undefined;
  let currentStart = 1;

  const finish = (endLine: number): SectionBounds | null => {
    if (currentLabel === label && endLine >= currentStart) {
      instance += 1;
      if (instance === n) {
        return { startLine: currentStart, endLine };
      }
    }
    return null;
  };

  const fnInterior = functionBodyInteriorLines(lines, nonExec.arrayInterior);

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const lineNum = i + 1;
    if (!raw || isNonSectionMarkerLine(lineNum, nonExec) || fnInterior.has(lineNum)) continue;
    const marker = detectSectionMarker(raw, lineNum);
    if (!marker) continue;

    if (END_MARKERS.includes(marker.type)) {
      const resolved = finish(i);
      if (resolved) return resolved;
      currentLabel = undefined;
      currentStart = i + 2;
    } else if (START_MARKERS.includes(marker.type)) {
      const resolved = finish(i);
      if (resolved) return resolved;
      currentLabel = marker.name;
      currentStart = i + 2;
    }
  }

  return finish(lines.length);
}

/**
 * Finds all live visible candidate lines matching `matchesLine` across the file,
 * excluding here-document bodies, multiline array interiors, and multiline
 * quoted-string continuations, and tagging each with its logical section label.
 */
export function findVisibleCandidates(content: string, matchesLine: LineMatcher): ScopedCandidate[] {
  const splitLines = splitLinesPreservingEol(content);
  const lines = splitLines.map((item) => item.text);
  const nonExec = nonExecutableLineNumbers(content);
  const sectionByLine = mapLinesToSections(lines, nonExec);
  const candidates: ScopedCandidate[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    if (isNonExecutableLine(lineNum, nonExec)) continue;
    const text = lines[i] ?? "";
    if (matchesLine(text)) {
      candidates.push({
        lineNumber: lineNum,
        section: sectionByLine[i] ?? "Unlabeled",
        rawLine: text,
      });
    }
  }

  return candidates;
}

/** Why a scoped replacement did not happen */
export type ScopedReplaceFailure = "not-found" | "ambiguous" | "unsupported" | "stale";

export interface ScopedReplaceResult {
  /** Content after the replacement (unchanged when `found` is false) */
  content: string;
  /** Whether exactly one unambiguous target was replaced */
  found: boolean;
  /** Set when `found` is false: no match, several candidates, unsupported syntax, or stale file revision */
  reason?: ScopedReplaceFailure;
  /** Live matching candidates when `reason` is `ambiguous` or `stale` */
  candidates?: ScopedCandidate[];
  /** SHA-256 revision matching the returned `content` */
  currentRevision?: string;
}

/** A line-level predicate: does this line hold a definition the UI displayed? */
export type LineMatcher = (line: string) => boolean;

/**
 * Applies `pattern` to the single line at `index`, preserving every untouched
 * line's exact original EOL separator (`\r\n` vs `\n`). Deleting a line (the
 * replacer returns an empty string) removes it entirely rather than leaving
 * a blank. Returns null when the write pattern cannot parse the line.
 */
function applyToLine(
  splitLines: readonly SplitLine[],
  index: number,
  pattern: RegExp,
  replacer: (match: string) => string,
): string | null {
  const single = new RegExp(pattern.source, pattern.flags.replace("g", ""));
  const entry = splitLines[index];
  const line = entry?.text ?? "";
  if (!entry || !single.test(line)) {
    return null;
  }
  const replaced = line.replace(single, replacer);
  const out = splitLines.map((item) => ({ ...item }));
  if (replaced === "" && line !== "") {
    if (index === out.length - 1 && entry.sep === "" && out.length > 1) {
      out[out.length - 2]!.sep = "";
    }
    out.splice(index, 1);
  } else {
    out[index]!.text = replaced;
  }
  return out.map((item) => `${item.text}${item.sep}`).join("");
}

/**
 * Replaces the definition of one item, resolved in this order:
 *
 * 1. Revision check: when `exactTarget.expectedRevision` is provided and the
 *    current file revision differs, abort with `reason: "stale"` and live
 *    candidates — never modify a shifted line.
 * 2. Exact-line target: when `exactTarget.lineNumber` is provided, operate
 *    strictly on that physical line (returning `unsupported` if its syntax
 *    cannot be rewritten safely, or `stale` if the line is non-executable or no
 *    longer matches). Never fall through to a namesake elsewhere in the file.
 * 3. Section-scoped fallback (callers without exact line identity): resolve
 *    the item's section instance (or unlabeled regions for `"Unlabeled"`). Act
 *    only when it holds exactly one visible definition; return `ambiguous` with
 *    candidates when several exist, or `not-found`/`stale` when missing — never
 *    silently modify a namesake in another section.
 * 4. Without a section label or exact line (legacy paths), the first visible
 *    executable definition in the file is used.
 *
 * A refusal never modifies content — the caller surfaces the reason or pushes
 * the disambiguation chooser.
 */
export function replaceFirstScoped(
  content: string,
  sectionLabel: string | undefined,
  pattern: RegExp,
  replacer: (match: string) => string,
  matchesLine: LineMatcher,
  sectionOccurrence = 0,
  exactTarget?: ExactTarget,
): ScopedReplaceResult {
  const inputRevision = computeContentRevision(content);
  const splitLines = splitLinesPreservingEol(content);
  const lines = splitLines.map((item) => item.text);
  const nonExec = nonExecutableLineNumbers(content);

  const resolve = (index: number): ScopedReplaceResult => {
    const rawLine = splitLines[index]?.text ?? "";
    if (nonExec.continuedLines.has(index + 1) || !isCompleteSingleLineDeclaration(rawLine)) {
      return { content, found: false, reason: "unsupported", currentRevision: inputRevision };
    }
    const replaced = applyToLine(splitLines, index, pattern, replacer);
    return replaced === null
      ? { content, found: false, reason: "unsupported", currentRevision: inputRevision }
      : { content: replaced, found: true, currentRevision: computeContentRevision(replaced) };
  };

  // 1. Stale revision guard — abort before touching any line if disk content changed
  if (exactTarget?.expectedRevision !== undefined && inputRevision !== exactTarget.expectedRevision) {
    return {
      content,
      found: false,
      reason: "stale",
      candidates: findVisibleCandidates(content, matchesLine),
      currentRevision: inputRevision,
    };
  }

  // 2. Exact physical line targeting — never fall through to another line/section
  if (exactTarget?.lineNumber !== undefined) {
    const idx = exactTarget.lineNumber - 1;
    if (
      idx >= 0 &&
      idx < lines.length &&
      !isNonExecutableLine(exactTarget.lineNumber, nonExec) &&
      matchesLine(lines[idx] ?? "")
    ) {
      return resolve(idx);
    }
    return {
      content,
      found: false,
      reason: "stale",
      candidates: findVisibleCandidates(content, matchesLine),
      currentRevision: inputRevision,
    };
  }

  // 3. Section-scoped resolution without cross-section fallthrough
  if (sectionLabel) {
    if (sectionLabel === "Unlabeled") {
      const sectionByLine = mapLinesToSections(lines, nonExec);
      const inUnlabeled: number[] = [];
      for (let i = 0; i < lines.length; i += 1) {
        if (isNonExecutableLine(i + 1, nonExec)) continue;
        if (sectionByLine[i] === "Unlabeled" && matchesLine(lines[i] ?? "")) {
          inUnlabeled.push(i);
        }
      }
      if (inUnlabeled.length === 1) {
        return resolve(inUnlabeled[0]!);
      }
      if (inUnlabeled.length > 1) {
        return {
          content,
          found: false,
          reason: "ambiguous",
          candidates: inUnlabeled.map((idx) => ({
            lineNumber: idx + 1,
            section: "Unlabeled",
            rawLine: lines[idx] ?? "",
          })),
          currentRevision: inputRevision,
        };
      }
      return { content, found: false, reason: "not-found", currentRevision: inputRevision };
    }

    const bounds = findSectionInstanceBounds(lines, nonExec, sectionLabel, sectionOccurrence);
    if (!bounds) {
      // Never silently edit a namesake in another section when the targeted
      // section vanished or cannot be resolved — abort without writing and
      // return live candidates so the UI can ask the user to disambiguate.
      const candidates = findVisibleCandidates(content, matchesLine);
      if (candidates.length === 0) {
        return { content, found: false, reason: "not-found", currentRevision: inputRevision };
      }
      return {
        content,
        found: false,
        reason: candidates.length > 1 ? "ambiguous" : "stale",
        candidates,
        currentRevision: inputRevision,
      };
    }

    const inSection: number[] = [];
    for (let i = bounds.startLine - 1; i < bounds.endLine; i += 1) {
      if (isNonExecutableLine(i + 1, nonExec)) continue;
      if (matchesLine(lines[i] ?? "")) inSection.push(i);
    }
    if (inSection.length === 1) {
      return resolve(inSection[0]!);
    }
    if (inSection.length > 1) {
      return {
        content,
        found: false,
        reason: "ambiguous",
        candidates: inSection.map((idx) => ({
          lineNumber: idx + 1,
          section: sectionLabel,
          rawLine: lines[idx] ?? "",
        })),
        currentRevision: inputRevision,
      };
    }
    return { content, found: false, reason: "not-found", currentRevision: inputRevision };
  }

  // 4. Legacy unscoped fallback (no sectionLabel and no lineNumber)
  const first = lines.findIndex((line, i) => !isNonExecutableLine(i + 1, nonExec) && matchesLine(line));
  if (first === -1) {
    return { content, found: false, reason: "not-found", currentRevision: inputRevision };
  }
  return resolve(first);
}
