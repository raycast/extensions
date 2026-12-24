/** Small display helpers. No secrets ever pass through here. */

import { getPreferenceValues } from "@raycast/api";

/**
 * Strip the user-configured "Hide Name Prefix" from a device name for list-row
 * display (e.g. "corp-C02XYZ…" → "C02XYZ…"), so the distinguishing tail
 * leads instead of being truncated away. Case-insensitive; never returns empty
 * (falls back to the raw name if the whole name equals the prefix). The full
 * name is still shown in the detail view and kept searchable.
 */
export function stripNamePrefix(name?: string): string {
  const raw = (name ?? "").trim();
  if (!raw) return raw;
  const prefix = (getPreferenceValues<{ hideNamePrefix?: string }>().hideNamePrefix ?? "").trim();
  if (prefix && raw.toLowerCase().startsWith(prefix.toLowerCase())) {
    return raw.slice(prefix.length).trim() || raw;
  }
  return raw;
}

/** Format an ISO timestamp as a human, locale-aware "short date + time". */
export function formatDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Relative "last seen" phrasing, e.g. "3 days ago". */
export function relativeFromNow(iso?: string): string {
  if (!iso) return "never";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const diffMs = Date.now() - d.getTime();
  const mins = Math.round(diffMs / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

/** MB → human GB/TB, rounded sensibly. */
export function formatRam(megabytes?: number): string {
  if (!megabytes || megabytes <= 0) return "—";
  const gb = megabytes / 1024;
  if (gb >= 1024) return `${(gb / 1024).toFixed(gb % 1024 === 0 ? 0 : 1)} TB`;
  return `${Math.round(gb)} GB`;
}

export function yesNo(value?: boolean): string {
  if (value === undefined || value === null) return "—";
  return value ? "Yes" : "No";
}

export function orDash(value?: string | number | null): string {
  if (value === undefined || value === null || value === "") return "—";
  return String(value);
}

/**
 * Trim and cap a string to `max` characters, appending an ellipsis when cut.
 * Used to keep long labels (e.g. extension-attribute names) on a single line so
 * they don't wrap and inflate a table row's height.
 */
export function truncate(value?: string | null, max = 40): string {
  const s = (value ?? "").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** Every line-break form markdown recognises, including a lone carriage return. */
const LINE_BREAKS = /\s*[\r\n\u2028\u2029]+\s*/g;

/**
 * Make Jamf-supplied text render literally: collapse line breaks (which could
 * start headings, quotes, lists or tables), escape inline markdown and HTML,
 * escape a leading list or rule marker, and break bare URLs with a zero-width
 * space so they don't become clickable links.
 */
export function escapeInline(s: string): string {
  return s
    .replace(LINE_BREAKS, " ")
    .trimStart()
    .replace(/([\\`*_~[\]<>|#])/g, "\\$1")
    .replace(/^([-+=])/, "\\$1")
    .replace(/^(\d+)([.)])/, "$1\\$2")
    .replace(/:\/\//g, ":\u200B//")
    .replace(/\bwww\./gi, (m) => `${m.slice(0, 3)}\u200B.`);
}

/**
 * Text safe to place inside a markdown code span. Backticks can't be escaped
 * there and a blank line ends the span, so both are replaced.
 */
export function codeSpan(s: string): string {
  return `\`${s.replace(LINE_BREAKS, " ").replace(/`/g, "'")}\``;
}

/** Text safe inside a ``` fence: no backticks, so it can't close the fence. */
export function fenceSafe(s: string): string {
  return s.replace(/`/g, "'");
}

/**
 * Render extension attributes as a markdown definition list — one bullet each,
 * bold name then value. The value flows across the full pane width and wraps
 * naturally, avoiding the column-squeeze of a two-column table. Names are
 * truncated; names and values are escaped so arbitrary org-defined EA content
 * renders literally. Newlines are collapsed to keep each attribute one line.
 */
export function extensionAttributesMarkdown(
  attrs: Array<{ name?: string; values: string[] }>,
): string {
  return attrs
    .map((ea) => {
      const value = escapeInline(
        ea.values
          .join(", ")
          .replace(/\s*\n\s*/g, " ")
          .trim(),
      );
      return `- **${escapeInline(truncate(ea.name))}:** ${value || "—"}`;
    })
    .join("\n");
}

/** True if a FileVault/OS status string reads as "on/encrypted". */
export function isEncrypted(status?: string): boolean {
  if (!status) return false;
  return (
    /encrypted|enabled|valid/i.test(status) && !/not|un|decrypt|disabled|invalid|some/i.test(status)
  );
}
