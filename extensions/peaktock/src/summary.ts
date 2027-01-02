import { utcNoon } from "./format";

export const SUPPORTED_SCHEMA_VERSION = 1;

/**
 * Version 1 of the reply PeakTock sends over its local socket (see `socket.ts`).
 * `null` means the value or its baseline is unavailable.
 */
export type TodaySummary = {
  schemaVersion: 1;
  /** Local calendar date of the stats, `YYYY-MM-DD`. */
  date: string;
  /** IANA time zone the app used for `date`, for example `Europe/Berlin`. */
  timeZone: string;
  /** When PeakTock built the reply, Unix epoch milliseconds. */
  generatedAt: number;
  /** Today's WPM. */
  wpm: number | null;
  /** Words typed today. */
  wordsTyped: number | null;
  /** Today's first-pass word accuracy, percent from 0 to 100. */
  accuracy: number | null;
  /** 7-day average WPM, the baseline for the WPM trend. */
  wpmAvg7d: number | null;
  /** Daily average words typed. */
  wordsDailyAvg: number | null;
  /** 7-day average accuracy, percent from 0 to 100, the baseline for the accuracy trend. */
  accuracyAvg7d: number | null;
};

export type EmptyReason =
  /** No socket, or nothing answers on it: PeakTock is not running. */
  | "notRunning"
  /** The connection failed or timed out, or PeakTock answered with an error. */
  | "unavailable"
  /** Not JSON, or a version 1 reply with missing or invalid fields. */
  | "malformed"
  /** Valid JSON with a schema version this extension does not know. */
  | "unknownSchema"
  /** A valid summary for a day other than today. */
  | "notToday"
  /** A valid summary for today with no metric values yet. */
  | "noData";

export type SummaryResult = { kind: "ok"; summary: TodaySummary } | { kind: "empty"; reason: EmptyReason };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** An IANA zone name such as `Europe/Berlin`, `UTC` or `Etc/GMT+2`. Offsets such as `+02:00` start with a sign. */
const IANA_ZONE_PATTERN = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/;

/** A real calendar date in `YYYY-MM-DD` form: rejects `2026-02-31` and `2026-13-01`. */
function isCalendarDate(date: string): boolean {
  if (!DATE_PATTERN.test(date)) return false;
  const [year, month, day] = date.split("-").map(Number);
  const parsed = utcNoon(year, month, day);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

/** An IANA time-zone name that this runtime knows. UTC offsets are not accepted. */
function isValidTimeZone(timeZone: string): boolean {
  if (!IANA_ZONE_PATTERN.test(timeZone)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

type MetricRule = { max?: number; integer?: boolean };

/**
 * A non-negative finite number, optionally capped or required to be an integer
 * (PeakTock sends `wpm` and `wordsTyped` as Swift `Int`), or `null`.
 * `undefined` means invalid.
 */
function readMetric(record: Record<string, unknown>, key: string, rule: MetricRule = {}): number | null | undefined {
  const value = record[key];
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  if (rule.integer && !Number.isInteger(value)) return undefined;
  if (rule.max !== undefined && value > rule.max) return undefined;
  return value;
}

/** Today's date as `YYYY-MM-DD` in the given time zone, or in the system time zone. */
export function localDateString(now: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * Parses one reply line. Never throws: every failure becomes an empty state, so
 * the widget always completes its load.
 *
 * `today` is the current local date as `YYYY-MM-DD` in the system time zone.
 */
export function parseSummary(text: string, today: string): SummaryResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { kind: "empty", reason: "malformed" };
  }
  if (!isRecord(json)) return { kind: "empty", reason: "malformed" };

  const version = json.schemaVersion;
  if (version !== SUPPORTED_SCHEMA_VERSION) {
    // A reply without a version is not a PeakTock summary of any known shape.
    return { kind: "empty", reason: typeof version === "number" ? "unknownSchema" : "malformed" };
  }

  const { date, timeZone, generatedAt } = json;
  if (typeof date !== "string" || !isCalendarDate(date)) return { kind: "empty", reason: "malformed" };
  if (typeof timeZone !== "string" || !isValidTimeZone(timeZone)) return { kind: "empty", reason: "malformed" };
  // The timestamp must also be a valid JavaScript Date (at most 8.64e15 ms), or the tooltip cannot format it.
  // An integer, as PeakTock sends Unix epoch milliseconds as a Swift `Int64`.
  if (
    typeof generatedAt !== "number" ||
    !Number.isInteger(generatedAt) ||
    generatedAt <= 0 ||
    Number.isNaN(new Date(generatedAt).getTime())
  ) {
    return { kind: "empty", reason: "malformed" };
  }

  const wpm = readMetric(json, "wpm", { integer: true });
  const wordsTyped = readMetric(json, "wordsTyped", { integer: true });
  const accuracy = readMetric(json, "accuracy", { max: 100 });
  const wpmAvg7d = readMetric(json, "wpmAvg7d");
  const wordsDailyAvg = readMetric(json, "wordsDailyAvg");
  const accuracyAvg7d = readMetric(json, "accuracyAvg7d", { max: 100 });
  if (
    wpm === undefined ||
    wordsTyped === undefined ||
    accuracy === undefined ||
    wpmAvg7d === undefined ||
    wordsDailyAvg === undefined ||
    accuracyAvg7d === undefined
  ) {
    return { kind: "empty", reason: "malformed" };
  }

  if (date !== today) return { kind: "empty", reason: "notToday" };
  if (wpm === null && wordsTyped === null && accuracy === null) return { kind: "empty", reason: "noData" };

  return {
    kind: "ok",
    summary: {
      schemaVersion: SUPPORTED_SCHEMA_VERSION,
      date,
      timeZone,
      generatedAt,
      wpm,
      wordsTyped,
      accuracy,
      wpmAvg7d,
      wordsDailyAvg,
      accuracyAvg7d,
    },
  };
}
