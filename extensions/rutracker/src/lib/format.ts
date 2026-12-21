import { Color, Icon, type Keyboard } from "@raycast/api";
import { resolveTorrentStatus } from "./parsers/api";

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

export function getRevealInFileManagerTitle(): string {
  return process.platform === "win32" ? "Show in File Explorer" : "Show in Finder";
}

/**
 * Escapes inline Markdown formatting characters in plain text without escaping
 * `]`, `(`, `)`, or `-` (which can form `\[...\]` or `\(...\)` KaTeX math on Raycast for Windows).
 */
export function escapeMarkdownText(text: string): string {
  return text.replace(/[\\`*_~[<]/g, "\\$&");
}

/** Collapses newlines and escapes unescaped pipe characters for a single GFM table cell. */
export function escapeMarkdownCell(value: string): string {
  return value
    .replace(/\r\n|\r|\n/g, " ")
    .replace(/(\\*)\|/g, (_, slashes: string) => (slashes.length % 2 === 0 ? `${slashes}\\|` : `${slashes}|`))
    .trim();
}

/** Builds a clean GitHub-Flavored Markdown table (safe against Windows bullet-list red dots). */
export function buildMarkdownTable(headers: string[], rows: string[][]): string {
  if (headers.length === 0 || rows.length === 0) {
    return "";
  }
  const head = `| ${headers.map(escapeMarkdownCell).join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${headers.map((_, idx) => escapeMarkdownCell(row[idx] ?? "")).join(" | ")} |`);
  return [head, sep, ...body].join("\n");
}

/** Builds a two-column Key / Value Markdown table, omitting rows with empty keys. */
export function buildKeyValueTable(rows: Array<[string, string]>, keyHeader = "Field", valueHeader = "Value"): string {
  const validRows = rows.filter(([k]) => k.trim().length > 0);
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

/** Escapes special Markdown inline code ticks in identifiers or paths. */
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

/** Formats an ISO timestamp or date string into a compact YYYY-MM-DD (HH:MM) display label. */
export function formatShortDate(isoOrRaw?: string): string {
  if (!isoOrRaw) return "";
  const trimmed = isoOrRaw.trim();
  const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/);
  if (m) {
    return m[2] ? `${m[1]} ${m[2]}` : m[1];
  }
  return trimmed;
}

/** Formats a millisecond timestamp as a short relative age label. */
export function formatRelativeAge(timestampMs: number | null | undefined): string {
  if (!timestampMs || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return "unknown";
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export interface TorrentStatusBadge {
  label: string;
  shortLabel: string;
  color: Color;
  icon: Icon;
  downloadable: boolean;
}

export function getStatusBadge(input: {
  code?: number;
  symbol?: string;
  status?: string;
}): TorrentStatusBadge | undefined {
  if (input.code === undefined && !input.symbol && !input.status) return undefined;
  const info = resolveTorrentStatus({
    code: input.code,
    symbol: input.symbol,
    status: input.status,
  });

  switch (info.status) {
    case "approved":
      return {
        label: info.label_en,
        shortLabel: "Verified",
        color: Color.Green,
        icon: Icon.CheckCircle,
        downloadable: true,
      };
    case "not_approved":
      return {
        label: info.label_en,
        shortLabel: "Unchecked",
        color: Color.SecondaryText,
        icon: Icon.Circle,
        downloadable: true,
      };
    case "checking":
      return {
        label: info.label_en,
        shortLabel: "Checking",
        color: Color.Blue,
        icon: Icon.Clock,
        downloadable: true,
      };
    case "need_edit":
    case "doubtful":
    case "temporary":
      return {
        label: info.label_en,
        shortLabel: info.label_en,
        color: Color.Orange,
        icon: Icon.ExclamationMark,
        downloadable: info.downloadable ?? true,
      };
    case "closed":
    case "dup":
    case "copyright":
    case "consumed":
    case "no_desc":
    case "premod":
      return {
        label: info.label_en,
        shortLabel: info.label_en,
        color: Color.Red,
        icon: Icon.XMarkCircle,
        downloadable: false,
      };
    default:
      return {
        label: info.label_en,
        shortLabel: info.label_en,
        color: Color.SecondaryText,
        icon: Icon.QuestionMarkCircle,
        downloadable: true,
      };
  }
}

export function formatCount(n: number | undefined): string {
  if (n === undefined || !Number.isFinite(n)) return "0";
  return n.toLocaleString("en-US");
}
