import type { Keyboard } from "@raycast/api";

/** Creates a cross-platform Raycast shortcut using Cmd on macOS and Ctrl on Windows. */
export function modShortcut(extraModifiers: ("shift" | "alt")[], key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  const macModifiers: Keyboard.KeyModifier[] = [
    "cmd",
    ...extraModifiers.map((mod): Keyboard.KeyModifier => (mod === "alt" ? "opt" : mod)),
  ];
  const winModifiers: Keyboard.KeyModifier[] = ["ctrl", ...extraModifiers];

  return {
    macOS: { modifiers: macModifiers, key },
    Windows: { modifiers: winModifiers, key },
  };
}

/** Truncates text cleanly without splitting UTF-16 surrogate pairs. */
export function truncateText(
  text: string,
  maxLength: number,
): { text: string; truncated: boolean; originalLength: number } {
  const originalLength = text.length;
  if (maxLength <= 0 || originalLength <= maxLength) {
    return { text, truncated: false, originalLength };
  }
  let cut = maxLength;
  const code = text.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) {
    cut -= 1;
  }
  return {
    text: text.slice(0, cut).trimEnd() + "…",
    truncated: true,
    originalLength,
  };
}

/**
 * Escapes inline Markdown formatting characters in plain text without escaping
 * `[`, `]`, `(`, `)`, or `-`, because Raycast for Windows treats even an unpaired
 * `\[` or `\(` as opening KaTeX math and renders the paragraph in red error text.
 * Breaks Markdown `[label](url)` links safely with a zero-width space instead.
 */
export function escapeMarkdownText(text: string): string {
  return text.replace(/[\\`*_~|<]/g, "\\$&").replace(/\]\(/g, "]\u200B(");
}

/** Escapes text used inside `[label](url)` or `![alt](url)` brackets safely. */
export function escapeMarkdownLinkLabel(text: string): string {
  return escapeMarkdownText(
    text
      .replace(/[\r\n]+/g, " ")
      .replace(/\[/g, "(")
      .replace(/\]/g, ")"),
  ).trim();
}

/** Collapses newlines and escapes only unescaped pipe characters for a single GFM table cell. */
export function escapeMarkdownCell(value: string): string {
  return value
    .replace(/\r\n|\r|\n/g, " ")
    .replace(/(\\*)\|/g, (_, slashes: string) => (slashes.length % 2 === 0 ? `${slashes}\\|` : `${slashes}|`))
    .trim();
}

/** Builds a clean GitHub-Flavored Markdown table. */
export function buildMarkdownTable(headers: string[], rows: string[][]): string {
  if (headers.length === 0 || rows.length === 0) {
    return "";
  }
  const head = `| ${headers.map(escapeMarkdownCell).join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${headers.map((_, idx) => escapeMarkdownCell(row[idx] ?? "")).join(" | ")} |`);
  return [head, sep, ...body].join("\n");
}

/** Builds a two-column Key / Value Markdown table, omitting rows with empty keys or values. */
export function buildKeyValueTable(rows: Array<[string, string]>, keyHeader = "Field", valueHeader = "Value"): string {
  const validRows = rows.filter(([k, v]) => k.trim().length > 0 && v.trim().length > 0);
  return buildMarkdownTable(
    [keyHeader, valueHeader],
    validRows.map(([k, v]) => [`**${escapeMarkdownText(k.trim())}**`, v]),
  );
}

/** Wraps content in a fenced Markdown block safe against inner backtick runs. */
export function buildSafeCodeBlock(content: string, language = ""): string {
  const matches = content.match(/`+/g);
  const longestRun = matches ? matches.reduce((max, m) => Math.max(max, m.length), 0) : 0;
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}${language}\n${content}\n${fence}`;
}

/** Escapes special Markdown inline code ticks in identifiers or slugs. */
export function inlineCode(text: string): string {
  if (text.length === 0) {
    return "";
  }
  const matches = text.match(/`+/g);
  const longestRun = matches ? matches.reduce((max, m) => Math.max(max, m.length), 0) : 0;
  const ticks = "`".repeat(longestRun + 1);
  const needsPadding =
    text.startsWith("`") ||
    text.endsWith("`") ||
    (text.startsWith(" ") && text.endsWith(" ") && text.trim().length > 0);
  return needsPadding ? `${ticks} ${text} ${ticks}` : `${ticks}${text}${ticks}`;
}

/**
 * Replaces Markdown unordered list markers at line start (including inside blockquotes)
 * outside fenced code blocks with clean Unicode bullets so Raycast for Windows never
 * renders bright red accent dots.
 */
export function sanitizeMarkdownForRaycast(markdown: string): string {
  const lines = markdown.split("\n");
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  return lines
    .map((line) => {
      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
      if (fenceMatch) {
        const marker = fenceMatch[1];
        if (!inFence) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
        } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
          inFence = false;
        }
        return line;
      }
      if (inFence) {
        return line;
      }
      return line.replace(/^(\s*(?:>\s*)*)[-*+]\s+/, "$1• ");
    })
    .join("\n");
}

/** Formats an integer count cleanly (e.g. 12,340). */
export function formatCount(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) {
    return "0";
  }
  return Math.round(value).toLocaleString("en-US");
}

/** Formats a millisecond timestamp as a short relative age label. */
export function formatRelativeAge(timestampMs: number | null | undefined): string {
  if (!timestampMs || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return "unknown";
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 10) {
    return "just now";
  }
  if (diffSec < 60) {
    return `${diffSec}s ago`;
  }
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    return `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/** Formats an ISO or forum date string into a compact single-line display string. */
export function formatDisplayDate(raw: string | undefined): string {
  if (!raw) {
    return "";
  }
  const s = raw.trim();
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]} ${isoMatch[2]}`;
  }
  return s;
}
