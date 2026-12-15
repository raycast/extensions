const shortTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function parseDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** "Now", "4m", "2h", "Yesterday", "Dec 3": short enough for a list accessory. */
export function relativeTime(date: Date | undefined, now = new Date()): string {
  if (!date) return "";
  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  if (seconds < 45) return "Now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24 && isSameDay(date, now)) return `${hours}h`;
  if (isYesterday(date, now)) return "Yesterday";
  return shortDate.format(date);
}

export function formatFullDate(date: Date | undefined): string {
  return date ? fullDate.format(date) : "";
}

export function formatClock(date: Date | undefined): string {
  return date ? shortTime.format(date) : "";
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function isYesterday(date: Date, now = new Date()): boolean {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  return isSameDay(date, yesterday);
}

/** The section a dated item belongs in, newest first. */
export function daySection(date: Date | undefined, now = new Date()): "Today" | "Yesterday" | "This Week" | "Earlier" {
  if (!date) return "Earlier";
  if (isSameDay(date, now)) return "Today";
  if (isYesterday(date, now)) return "Yesterday";
  const days = (now.getTime() - date.getTime()) / 86_400_000;
  return days < 7 ? "This Week" : "Earlier";
}

/** 3:07, or 1:02:44 past an hour. */
export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds)) return "";
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "25 min", "1 hr 30 min". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "";
  if (bytes < 1000) return `${bytes} bytes`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Text shown as Markdown exactly as written: no stray emphasis, headings or links. */
/**
 * Keeps plain text plain in Raycast's Markdown. Only characters that format
 * are escaped: Raycast reads `\(`, `\[` and `$` as LaTeX math, so parentheses,
 * brackets and hyphens stay as they are, and `$` is escaped.
 */
export function escapeMarkdown(text: string): string {
  return text
    .replace(/([\\`*_~|<$])/g, "\\$1")
    .replace(/^(\s*)([#>])/gm, "$1\\$2")
    .split("\n")
    .join("  \n");
}

export function truncate(text: string, length: number): string {
  const single = text.replace(/\s+/g, " ").trim();
  return single.length > length ? `${single.slice(0, length - 1)}…` : single;
}
