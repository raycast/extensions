import { joinLines, splitLinesPreserveEmpty } from "../types";

export type SpreadPastePlacement = "replace" | "prefix" | "suffix";

export interface SpreadPasteOptions {
  repeat: boolean;
  skipEmpty: boolean;
  placement?: SpreadPastePlacement;
  placementSeparator?: string;
  strictLineMatch?: boolean;
}

export interface SpreadPasteResult {
  output: string;
  warning?: string;
  report?: string;
}

function formatSpreadPastePreview(targetLines: string[], clipLines: string[]): string {
  const count = Math.max(targetLines.length, clipLines.length);
  const rows: string[] = [];
  for (let i = 0; i < count; i++) {
    const hasTarget = i < targetLines.length;
    const hasClip = i < clipLines.length;
    if (hasTarget && hasClip) {
      rows.push(`${i + 1}: ${targetLines[i]} <-> ${clipLines[i]}`);
    } else if (hasTarget) {
      rows.push(`${i + 1}: ${targetLines[i]} <-> (unmatched)`);
    } else {
      rows.push(`${i + 1}: (unmatched) <-> ${clipLines[i]}`);
    }
  }
  return joinLines(rows);
}

export function spreadPasteWithWarning(
  input: string,
  clipboard: string,
  options: SpreadPasteOptions,
): SpreadPasteResult {
  const targetLines = splitLinesPreserveEmpty(input);
  let normalizedClipboard = clipboard.replace(/\r\n/g, "\n");
  if (normalizedClipboard.endsWith("\n")) {
    normalizedClipboard = normalizedClipboard.slice(0, -1);
  }
  const rawClipLines = splitLinesPreserveEmpty(normalizedClipboard);
  const clipLines = options.skipEmpty ? rawClipLines.filter((l) => l !== "") : rawClipLines;
  const isMismatch = targetLines.length !== clipLines.length;

  if (options.strictLineMatch && isMismatch) {
    const preview = formatSpreadPastePreview(targetLines, clipLines);
    throw new Error(
      `Line count mismatch: ${targetLines.length} input line(s) vs ${clipLines.length} clipboard line(s).\n${preview}`,
    );
  }

  if (clipLines.length === 0) {
    return {
      output: input,
      warning: targetLines.length > 0 ? "Clipboard has no lines to paste; input was left unchanged." : undefined,
      report: targetLines.length > 0 ? formatSpreadPastePreview(targetLines, clipLines) : undefined,
    };
  }

  const placement: SpreadPastePlacement = options.placement ?? "replace";
  const sep = options.placementSeparator ?? "";

  const output = joinLines(
    targetLines.map((line, i) => {
      if (!options.repeat && i >= clipLines.length) {
        return line;
      }
      const clip = clipLines[i % clipLines.length];
      if (placement === "prefix") {
        return `${clip}${sep}${line}`;
      }
      if (placement === "suffix") {
        return `${line}${sep}${clip}`;
      }
      return clip;
    }),
  );

  let warning: string | undefined;
  let report: string | undefined;
  if (isMismatch) {
    report = formatSpreadPastePreview(targetLines, clipLines);
    if (options.repeat) {
      warning = `Line count mismatch: ${targetLines.length} input line(s) vs ${clipLines.length} clipboard line(s). Clipboard lines were repeated.`;
    } else if (targetLines.length > clipLines.length) {
      const untouched = targetLines.length - clipLines.length;
      warning = `Line count mismatch: ${targetLines.length} input line(s) vs ${clipLines.length} clipboard line(s). Kept ${untouched} trailing line(s) unchanged.`;
    } else {
      const unused = clipLines.length - targetLines.length;
      warning = `Line count mismatch: ${targetLines.length} input line(s) vs ${clipLines.length} clipboard line(s). Ignored ${unused} extra clipboard line(s).`;
    }
  }

  return { output, warning, report };
}

export function spreadPaste(input: string, clipboard: string, options: SpreadPasteOptions): string {
  return spreadPasteWithWarning(input, clipboard, options).output;
}
