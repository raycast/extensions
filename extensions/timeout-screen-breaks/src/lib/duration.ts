/**
 * Helpers for parsing and formatting human friendly durations such as
 * "20s", "5m", "1h 30m" or "1:30:00".
 */

const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  sec: 1,
  secs: 1,
  second: 1,
  seconds: 1,
  m: 60,
  min: 60,
  mins: 60,
  minute: 60,
  minutes: 60,
  h: 3600,
  hr: 3600,
  hrs: 3600,
  hour: 3600,
  hours: 3600,
};

export type DurationUnit = "s" | "m" | "h";

/**
 * Parses a duration string into seconds.
 *
 * Supported formats:
 * - plain numbers, interpreted using `defaultUnit` ("20" -> 20 minutes when defaultUnit is "m")
 * - unit suffixes, optionally combined ("20s", "5m", "1h30m", "1h 30m", "1.5h")
 * - clock notation ("mm:ss" or "hh:mm:ss")
 *
 * Returns `undefined` when the input cannot be parsed.
 */
export function parseDuration(input: string | undefined, defaultUnit: DurationUnit = "m"): number | undefined {
  if (input === undefined) return undefined;
  const value = input.trim().toLowerCase();
  if (value.length === 0) return undefined;

  if (/^\d+(\.\d+)?$/.test(value)) {
    return Math.round(parseFloat(value) * UNIT_SECONDS[defaultUnit]);
  }

  const clock = value.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (clock) {
    const [, a, b, c] = clock;
    if (c !== undefined) return Number(a) * 3600 + Number(b) * 60 + Number(c);
    return Number(a) * 60 + Number(b);
  }

  const pattern = /(\d+(?:\.\d+)?)\s*([a-z]+)/g;
  let total = 0;
  let consumed = "";
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value)) !== null) {
    const unit = UNIT_SECONDS[match[2]];
    if (unit === undefined) return undefined;
    total += parseFloat(match[1]) * unit;
    consumed += match[0];
  }

  // Make sure the whole string was understood (ignoring whitespace).
  if (consumed.replace(/\s+/g, "") !== value.replace(/\s+/g, "")) return undefined;
  return Math.round(total);
}

/** Formats seconds as a compact string, e.g. 5400 -> "1h 30m", 20 -> "20s". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return parts.join(" ");
}

/** Formats a remaining time for status displays, rounding to whole minutes above one minute. */
export function formatRemaining(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Formats seconds as a clock, e.g. 75 -> "1:15", 3725 -> "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
