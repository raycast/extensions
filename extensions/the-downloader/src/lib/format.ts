/** Decimal units, like Finder and Explorer report file sizes. */
const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "—";
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  const digits = unit === 0 ? 0 : value < 10 ? 2 : value < 100 ? 1 : 0;
  return `${value.toFixed(digits)} ${UNITS[unit]}`;
}

export function formatSpeed(bytesPerSecond: number | undefined): string {
  return bytesPerSecond === undefined ? "—" : `${formatBytes(bytesPerSecond)}/s`;
}

/** `m:ss`, or `h:mm:ss` from an hour on. */
export function formatClock(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** `1:02:03`, or `0:00:41`: a recording's length, which always shows its hours. */
export function clockTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(total / 3600)}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}

/** A stream's bitrate, in bits per second as streams are measured: `105 kbit/s`, `4.3 Mbit/s`. */
export function formatBitrate(bitsPerSecond: number | undefined): string {
  if (bitsPerSecond === undefined || !Number.isFinite(bitsPerSecond) || bitsPerSecond < 0) return "—";
  if (bitsPerSecond >= 1_000_000) return `${(bitsPerSecond / 1_000_000).toFixed(1)} Mbit/s`;
  return `${Math.round(bitsPerSecond / 1000)} kbit/s`;
}

/** When a stream is scheduled to start, in local time: `14:30`, with the day when it is not today (`Dec 21, 14:30`). */
export function formatScheduled(at: number, now: number = Date.now()): string {
  const when = new Date(at);
  const time = when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (when.toDateString() === new Date(now).toDateString()) return time;
  const day = when.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(when.getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}),
  });
  return `${day}, ${time}`;
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Split text into at most `maxLines` lines of roughly `maxChars`, ending with an ellipsis if it was cut. */
export function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
    if (lines.length === maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  const used = lines.join(" ").length;
  if (lines.length === maxLines && used < text.replace(/\s+/g, " ").trim().length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length >= maxChars ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
  }
  return lines;
}

/**
 * One-line progress for a toast: `42% · 5.20 MB/s · 0:12 left`, skipping
 * whatever yt-dlp didn't report. A playlist leads with the video it is on: `2 of 5 · 42%`.
 */
export function progressMessage(p: {
  percent?: number;
  speed?: number;
  eta?: number;
  listIndex?: number;
  listTotal?: number;
}): string {
  const parts: string[] = [];
  if (p.listIndex && p.listTotal && p.listTotal > 1) parts.push(`${p.listIndex} of ${p.listTotal}`);
  if (p.percent !== undefined) parts.push(`${Math.floor(p.percent)}%`);
  if (p.speed !== undefined) parts.push(formatSpeed(p.speed));
  if (p.eta !== undefined) parts.push(`${formatClock(p.eta)} left`);
  return parts.join(" · ");
}

/** An error's message for a toast. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Backslash-escape Markdown syntax so text from a site (a video title, say)
 * renders as plain text — a `[title](url)` can't become a link.
 */
export function escapeMarkdown(text: string): string {
  // Not ] ( ): Raycast renders \( … \) and \[ … \] as LaTeX math, and an escaped [
  // already keeps any link or image from forming. $ is escaped so $…$ isn't math either.
  return text.replace(/[\\`*_{}[#+\-.!|<>~$]/g, "\\$&");
}

/**
 * Markdown from an untrusted source (an AI answer a web page could steer)
 * without images: Raycast loads them by itself, so one could carry chat text to
 * any server or make this Mac request a local address. Inline and reference
 * images become their alt text; image-like HTML tags are dropped. Links stay —
 * they only open when clicked.
 */
export function withoutImages(markdown: string): string {
  return (
    markdown
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/!\[([^\]]*)\]\[[^\]]*\]/g, "$1")
      .replace(/<(img|picture|source|video|audio|iframe|object|embed)\b[^>]*>/gi, "")
      // Every image starts with "![": whatever the patterns above missed (brackets in
      // the alt text, a shortcut reference like ![ref]) is left as a plain link. The
      // whole run of "!" goes, so "!![" can't fold back into "![".
      .replace(/!+\[/g, "[")
  );
}
