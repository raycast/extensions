import { normalizeLocale } from "../../text";
import { ExecutionResult, TransformSettings, joinLines, splitLinesPreserveEmpty } from "../../types";

export type DateTimeTarget = "iso" | "datetime" | "unixSeconds" | "unixMs" | "utc" | "local";
export type DateTimeCalendar = "gregorian" | "persian";

export interface ConvertDateTimeOptions {
  sourceTimezone?: string;
  targetTimezone?: string;
  calendar?: DateTimeCalendar;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function validateTimeZone(tz: string, label: string): string {
  const trimmed = tz.trim();
  if (trimmed === "") {
    return "";
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
  } catch {
    throw new Error(`Invalid ${label}: "${trimmed}". Use an IANA timezone such as "UTC" or "Asia/Tehran".`);
  }
  return trimmed;
}

function getDateParts(
  date: Date,
  timeZone: string,
  calendar: DateTimeCalendar,
): { year: string; month: string; day: string; hour: string; minute: string; second: string } {
  const locale = calendar === "persian" ? "en-US-u-ca-persian" : "en-US";
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  return {
    year: map.year ?? "0000",
    month: (map.month ?? "01").padStart(2, "0"),
    day: (map.day ?? "01").padStart(2, "0"),
    hour: (map.hour ?? "00").padStart(2, "0"),
    minute: (map.minute ?? "00").padStart(2, "0"),
    second: (map.second ?? "00").padStart(2, "0"),
  };
}

function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = getDateParts(new Date(utcMs), timeZone, "gregorian");
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

function formatOffset(offsetMs: number): string {
  if (offsetMs === 0) {
    return "Z";
  }
  const sign = offsetMs >= 0 ? "+" : "-";
  const totalMinutes = Math.round(Math.abs(offsetMs) / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${sign}${pad2(hours)}:${pad2(minutes)}`;
}

function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timeZone: string,
): Date | null {
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  if (Number.isNaN(guessUtc)) {
    return null;
  }
  const firstOffset = getTimeZoneOffsetMs(guessUtc, timeZone);
  let candidate = guessUtc - firstOffset;
  const refinedOffset = getTimeZoneOffsetMs(candidate, timeZone);
  if (refinedOffset !== firstOffset) {
    candidate = guessUtc - refinedOffset;
  }
  return new Date(candidate);
}

const BARE_DATETIME_REGEX = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/;
const HAS_EXPLICIT_TZ_REGEX = /(?:Z|GMT|UTC|[+-]\d{2}:?\d{2})$/i;

function parseDateLine(raw: string, sourceTimezone = ""): Date | null {
  if (/^-?\d{10}$/.test(raw)) {
    const date = new Date(Number(raw) * 1000);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (/^-?\d{10}\.\d{1,6}$/.test(raw)) {
    const date = new Date(Math.round(Number(raw) * 1000));
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (/^-?\d{13}$/.test(raw)) {
    const date = new Date(Number(raw));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (sourceTimezone && !HAS_EXPLICIT_TZ_REGEX.test(raw)) {
    const bareMatch = BARE_DATETIME_REGEX.exec(raw);
    if (bareMatch) {
      const year = Number(bareMatch[1]);
      const month = Number(bareMatch[2]);
      const day = Number(bareMatch[3]);
      const hour = bareMatch[4] ? Number(bareMatch[4]) : 0;
      const minute = bareMatch[5] ? Number(bareMatch[5]) : 0;
      const second = bareMatch[6] ? Number(bareMatch[6]) : 0;
      const ms = bareMatch[7] ? Number(bareMatch[7].padEnd(3, "0")) : 0;
      // Validate calendar rollover
      const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms));
      if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
        return null;
      }
      return zonedWallTimeToUtc(year, month, day, hour, minute, second, ms, sourceTimezone);
    }
  }

  // Treat bare "YYYY-MM-DD HH:mm:ss" strings without a timezone suffix as UTC for deterministic round-trips.
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw) ? `${raw.replace(" ", "T")}Z` : raw;
  const timestamp = Date.parse(normalized);
  if (Number.isNaN(timestamp)) {
    return null;
  }
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatPersianDate(date: Date, timeZone: string): string {
  const parts = getDateParts(date, timeZone, "persian");
  const faDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone,
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute} / ${faDate}`;
}

function formatDateLine(
  date: Date,
  target: DateTimeTarget,
  settings: TransformSettings,
  targetTimezone = "",
  calendar: DateTimeCalendar = "gregorian",
): string {
  if (target === "unixSeconds") {
    return Math.floor(date.getTime() / 1000).toString();
  }
  if (target === "unixMs") {
    return date.getTime().toString();
  }

  if (calendar === "persian") {
    return formatPersianDate(date, targetTimezone || "UTC");
  }

  if (targetTimezone) {
    switch (target) {
      case "iso": {
        const parts = getDateParts(date, targetTimezone, "gregorian");
        const offset = formatOffset(getTimeZoneOffsetMs(date.getTime(), targetTimezone));
        return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;
      }
      case "datetime": {
        const parts = getDateParts(date, targetTimezone, "gregorian");
        return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
      }
      case "utc":
        return date.toUTCString();
      case "local": {
        const locale = normalizeLocale(settings.customLocale);
        return new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeStyle: "medium",
          timeZone: targetTimezone,
        }).format(date);
      }
    }
  }

  switch (target) {
    case "iso":
      return date.toISOString();
    case "datetime":
      return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ${pad2(
        date.getUTCHours(),
      )}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())}`;
    case "utc":
      return date.toUTCString();
    case "local": {
      const locale = normalizeLocale(settings.customLocale);
      try {
        return new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeStyle: "medium",
        }).format(date);
      } catch {
        return date.toLocaleString();
      }
    }
  }
}

/**
 * Converts dates/timestamps line-by-line.
 * Note: `datetime` outputs and parses bare `YYYY-MM-DD HH:mm:ss` strings as UTC for deterministic round-trips
 * unless `sourceTimezone` / `targetTimezone` are explicitly specified.
 */
export function convertDateTime(
  input: string,
  target: DateTimeTarget,
  settings: TransformSettings,
  options: ConvertDateTimeOptions = {},
): ExecutionResult {
  const sourceTimezone = validateTimeZone(options.sourceTimezone ?? "", "Source Timezone");
  const targetTimezone = validateTimeZone(options.targetTimezone ?? "", "Target Timezone");
  const calendar: DateTimeCalendar = options.calendar === "persian" ? "persian" : "gregorian";

  const lines = splitLinesPreserveEmpty(input);
  const outputLines: string[] = [];
  let hasValid = false;
  let hasInvalid = false;

  for (const originalLine of lines) {
    const trimmed = originalLine.trim();
    if (trimmed.length === 0) {
      outputLines.push(originalLine);
      continue;
    }

    const parsed = parseDateLine(trimmed, sourceTimezone);
    if (!parsed) {
      hasInvalid = true;
      outputLines.push(originalLine);
      continue;
    }

    outputLines.push(formatDateLine(parsed, target, settings, targetTimezone, calendar));
    hasValid = true;
  }

  if (hasInvalid && !hasValid) {
    throw new Error("Failed to parse any lines as valid dates or timestamps.");
  }

  return {
    output: joinLines(outputLines),
    warning: hasInvalid ? "Some lines could not be parsed as dates and were left unchanged." : undefined,
  };
}
