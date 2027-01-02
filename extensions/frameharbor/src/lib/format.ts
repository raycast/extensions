import { homedir } from "node:os";
import { basename } from "node:path";

const LOCALE = "en-US";
const UNITS = ["bytes", "KB", "MB", "GB", "TB", "PB"];

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return bytes === 1 ? "1 byte" : `${Math.round(bytes)} bytes`;
  let value = bytes;
  let unit = 0;
  while (unit < UNITS.length - 1 && roundForUnit(value, unit) >= 1000) {
    value /= 1000;
    unit += 1;
  }
  return `${roundForUnit(value, unit)} ${UNITS[unit]}`;
}

function roundForUnit(value: number, unit: number): number {
  return unit < 2 ? Math.round(value) : Math.round(value * 10) / 10;
}

export function formatCount(count: number, noun: string, plural = `${noun}s`): string {
  return `${count.toLocaleString(LOCALE)} ${count === 1 ? noun : plural}`;
}

export function formatFiles({ files, bytes }: { files: number; bytes: number }): string {
  return `${formatCount(files, "file")}, ${formatBytes(bytes)}`;
}

export function formatRate(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function formatPercent(fraction: number): string {
  // Rounding down keeps "100%" for a job that is really done.
  return `${Math.floor(Math.min(Math.max(fraction, 0), 1) * 100)}%`;
}

export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 1) return "under 1 s";
  if (total < 60) return `${total} s`;
  if (total < 3600) return joinUnits(Math.floor(total / 60), "min", total % 60, "s");
  const minutes = Math.round(total / 60);
  return joinUnits(Math.floor(minutes / 60), "h", minutes % 60, "min");
}

function joinUnits(major: number, majorUnit: string, minor: number, minorUnit: string): string {
  return minor === 0 ? `${major} ${majorUnit}` : `${major} ${majorUnit} ${minor} ${minorUnit}`;
}

const day = new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium" });
const dayAndTime = new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeStyle: "short" });
const longDay = new Intl.DateTimeFormat(LOCALE, { dateStyle: "full" });

export function formatDateRange(from: Date, to: Date): string {
  return day.formatRange(from, to);
}

export function formatDateTime(date: Date): string {
  return dayAndTime.format(date);
}

export function formatDayHeading(date: Date, now: Date): string {
  if (isSameDay(date, now)) return "Today";
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (isSameDay(date, yesterday)) return "Yesterday";
  return longDay.format(date);
}

function isSameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

export function placeName(path: string): string {
  const [, root, volume] = path.split("/");
  return oneLine(root === "Volumes" && volume ? volume : basename(path) || path);
}

export function placeNames(paths: string[]): string {
  return new Intl.ListFormat(LOCALE, { type: "conjunction" }).format([...new Set(paths.map(placeName))]);
}

export function shortPath(path: string, home = homedir()): string {
  const isInHome = path === home || path.startsWith(`${home}/`);
  return oneLine(isInHome ? `~${path.slice(home.length)}` : path);
}

/** File and volume names may contain line breaks and other control characters. */
export function oneLine(text: string): string {
  return text.replace(/[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]+/gu, " ").trim();
}

/** CommonMark lets a backslash escape any ASCII punctuation, which also stops HTML, links and images. */
export function escapeMarkdown(text: string): string {
  return oneLine(text).replace(/[!-/:-@[-`{-~]/g, "\\$&");
}
