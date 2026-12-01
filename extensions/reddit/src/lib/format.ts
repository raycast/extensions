import type { Keyboard } from "@raycast/api";
import { redactSecrets } from "./cookies";
import { normalizeSubreddit } from "./urls";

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

/** Formats large vote/subscriber counts compactly (e.g. 12.4k, 1.5M). */
export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "0";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (abs >= 10_000) {
    return `${sign}${Math.round(abs / 1_000)}k`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return `${Math.round(value)}`;
}

/** Formats a duration in seconds into compact human-readable segments. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "Unknown";
  if (seconds <= 0) return "Expired";

  const total = Math.floor(seconds);
  if (total < 60) return `${total}s`;

  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/** Formats an ISO timestamp or epoch ms into a short relative time label. */
export function formatRelativeTime(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return "";
  const tsMs = typeof input === "number" ? input : Date.parse(input);
  if (!Number.isFinite(tsMs) || tsMs <= 0) return "";

  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

/** Formats an ISO date string into a readable short calendar date (e.g., Mar 14, 2024). */
export function formatShortDate(iso: string | undefined): string {
  if (!iso) return "Unknown";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "Unknown";
  return new Date(ms).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * Escapes inline Markdown formatting characters in dynamic plain text.
 * Intentionally avoids escaping `]`, `(`, `)`, and `-` so Raycast Windows KaTeX
 * never misparses `\[...\]` or `\(...\)` as LaTeX math expressions.
 */
export function escapeMarkdownText(text: string): string {
  return text.replace(/[\\`*_~[]/g, "\\$&");
}

/** Collapses newlines and escapes unescaped pipe characters for a single GFM table cell. */
export function escapeMarkdownCell(value: string): string {
  return value
    .replace(/\r\n|\r|\n/g, " ")
    .replace(/(\\*)\|/g, (_, slashes: string) => (slashes.length % 2 === 0 ? `${slashes}\\|` : `${slashes}|`))
    .trim();
}

/** Builds a clean GitHub-Flavored Markdown table (safe on Raycast for Windows). */
export function buildMarkdownTable(headers: string[], rows: string[][]): string {
  if (headers.length === 0 || rows.length === 0) return "";
  const head = `| ${headers.map(escapeMarkdownCell).join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${headers.map((_, idx) => escapeMarkdownCell(row[idx] ?? "")).join(" | ")} |`);
  return [head, sep, ...body].join("\n");
}

/** Builds a two-column Key / Value Markdown table, omitting empty keys. */
export function buildKeyValueTable(rows: Array<[string, string]>, keyHeader = "Field", valueHeader = "Value"): string {
  const validRows = rows.filter(([k, v]) => k.trim().length > 0 && v.trim().length > 0);
  return buildMarkdownTable(
    [keyHeader, valueHeader],
    validRows.map(([k, v]) => [`**${escapeMarkdownText(k.trim())}**`, v]),
  );
}

/** Wraps content in a fenced Markdown block safe against inner backticks. */
export function buildSafeCodeBlock(content: string, language = ""): string {
  const matches = content.match(/`+/g);
  const longestRun = matches ? matches.reduce((max, m) => Math.max(max, m.length), 0) : 0;
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}${language}\n${content}\n${fence}`;
}

/** Escapes special Markdown inline code ticks in identifiers. */
export function inlineCode(text: string): string {
  if (text.length === 0) return "";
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
 * Rewrites unordered dash or asterisk bullet lines inside external Reddit user Markdown into
 * Windows-safe Unicode middle-dot lines so Raycast for Windows does not render bright red dots.
 */
export function sanitizeUserMarkdown(md: string): string {
  if (!md) return "";
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  let inFence = false;
  return lines
    .map((line) => {
      const trimmed = line.trimStart();
      if (/^(`{3,}|~{3,})/.test(trimmed)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line.replace(/^(\s*(?:>\s*)*)[-*+]\s+/, "$1\u2022 ");
    })
    .join("\n");
}

/** Parses comma-separated pinned subreddit names from extension preferences. */
export function parsePinnedSubreddits(raw: string | undefined, fallback: string[]): string[] {
  const source = raw?.trim() ? raw : fallback.join(",");
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of source.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      const normalized = normalizeSubreddit(trimmed, { allowMulti: false });
      const key = normalized.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(normalized);
      }
    } catch {
      // Ignore malformed preference entries without breaking the feed view.
    }
  }
  return out;
}

/** Truncates single-line preview text cleanly. */
export function truncateLine(text: string, maxLen: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (maxLen <= 0 || flat.length <= maxLen) return flat;
  return `${flat.slice(0, Math.max(1, maxLen - 1)).trimEnd()}\u2026`;
}

/** Produces a safe, secret-redacted human-readable error message. */
export function getErrorMessage(error: unknown, fallback = "An unexpected error occurred."): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : fallback;
  return redactSecrets(raw.trim() || fallback);
}
