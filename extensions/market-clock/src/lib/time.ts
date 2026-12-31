/**
 * Timezone helpers built on Intl only (no dependencies). All DST handling comes from the
 * IANA database shipped with the runtime.
 */

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = Sunday
}

/** A calendar date with no time or zone attached. */
export interface CalendarDate {
  year: number;
  month: number; // 1-12
  day: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      weekday: "short",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts: Record<string, string> = {};
  for (const part of partsFormatter(timeZone).formatToParts(date)) {
    parts[part.type] = part.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAYS[parts.weekday],
  };
}

/** Milliseconds the zone is ahead of UTC at the given instant. */
function zoneOffset(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** The instant at which the wall clock in `timeZone` reads the given date and time. */
export function zonedTimeToDate(date: CalendarDate, hour: number, minute: number, timeZone: string): Date {
  const guess = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  const firstOffset = zoneOffset(new Date(guess), timeZone);
  let result = guess - firstOffset;
  const secondOffset = zoneOffset(new Date(result), timeZone);
  if (secondOffset !== firstOffset) {
    const adjusted = guess - secondOffset;
    // A missing wall time in the spring gap falls forward by the size of the gap.
    result = zoneOffset(new Date(adjusted), timeZone) === secondOffset ? adjusted : Math.max(result, adjusted);
  }
  return new Date(result);
}

/** Shift by local dates while keeping the wall clock, even across 23- and 25-hour days. */
export function shiftCalendarDays(at: Date, days: number, timeZone: string): Date {
  if (days === 0) return at;
  const parts = zonedParts(at, timeZone);
  const date = zonedTimeToDate(addDays(parts, days), parts.hour, parts.minute, timeZone);
  date.setUTCSeconds(parts.second, at.getUTCMilliseconds());
  return date;
}

export function systemTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// ---------- calendar-date arithmetic (zone-free, done in UTC) ----------

export function toCalendarDate(date: Date, timeZone: string): CalendarDate {
  const p = zonedParts(date, timeZone);
  return { year: p.year, month: p.month, day: p.day };
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function weekdayOf(date: CalendarDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

export function dateKey(date: CalendarDate): string {
  const mm = String(date.month).padStart(2, "0");
  const dd = String(date.day).padStart(2, "0");
  return `${date.year}-${mm}-${dd}`;
}

export function parseHHMM(value: string): { hour: number; minute: number } {
  const [hour, minute] = value.split(":").map(Number);
  return { hour, minute };
}

// ---------- formatting ----------

export type HourFormat = "system" | "12h" | "24h";

const displayFormatters = new Map<string, Intl.DateTimeFormat>();

/** Display formatters are built once per locale, options and zone: constructing one is the slow part of Intl. */
function displayFormatter(locale: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = displayFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    displayFormatters.set(key, formatter);
  }
  return formatter;
}

export function formatClock(date: Date, hourFormat: HourFormat, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit", timeZone };
  if (hourFormat === "12h") options.hour12 = true;
  if (hourFormat === "24h") options.hourCycle = "h23";
  return displayFormatter(undefined, options).format(date);
}

/** "2 days and 14 hours", "53 minutes", "1 hour and 5 minutes" */
export function humanDuration(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (days > 0) return hours ? `${unit(days, "day")} and ${unit(hours, "hour")}` : unit(days, "day");
  if (hours > 0) return minutes ? `${unit(hours, "hour")} and ${unit(minutes, "minute")}` : unit(hours, "hour");
  return unit(minutes, "minute");
}

export function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.ceil(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}

const ZONE_ABBR_OVERRIDES: Record<string, string> = {
  "Asia/Hong_Kong": "HKT",
  "Asia/Shanghai": "CST",
  "Asia/Seoul": "KST",
};

/** Locales whose short zone names cover the exchanges' zones: EST, GMT, CET, IST, JST, AEDT, SAST, SGT. */
const ZONE_LOCALES = ["en-US", "en-GB", "en-IN", "en-AU", "ja-JP", "en-ZA", "en-SG"];

const zoneAbbrCache = new Map<string, string>();

/** "EST", "IST", "JST"; "GMT+4" when no locale has a name for the zone. */
export function zoneAbbr(date: Date, timeZone: string): string {
  if (ZONE_ABBR_OVERRIDES[timeZone]) return ZONE_ABBR_OVERRIDES[timeZone];
  // The name only changes at a DST switch, which always falls on the hour.
  const key = `${timeZone}|${Math.floor(date.getTime() / 3600000)}`;
  const cached = zoneAbbrCache.get(key);
  if (cached) return cached;

  let name = timeZone;
  for (const locale of ZONE_LOCALES) {
    const candidate = displayFormatter(locale, { timeZone, timeZoneName: "short" })
      .formatToParts(date)
      .find((p) => p.type === "timeZoneName")?.value;
    if (!candidate) continue;
    if (!/^(GMT|UTC)[+-−]/.test(candidate)) {
      name = candidate === "GMT+0" ? "GMT" : candidate;
      break;
    }
    if (name === timeZone) name = candidate;
  }
  zoneAbbrCache.set(key, name);
  return name;
}

/** "09:35 EST" */
export function clockWithZone(date: Date, hourFormat: HourFormat, timeZone: string): string {
  return `${formatClock(date, hourFormat, timeZone)} ${zoneAbbr(date, timeZone)}`;
}

/** "Fri 25 Dec" */
export function shortDay(date: Date, timeZone?: string): string {
  return displayFormatter("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone }).format(date);
}

/** "Fri" */
export function weekdayShort(date: Date, timeZone: string): string {
  return displayFormatter("en-US", { weekday: "short", timeZone }).format(date);
}

/** Whether two instants fall on the same calendar day in `timeZone`. */
export function sameDay(a: Date, b: Date, timeZone: string): boolean {
  return dateKey(toCalendarDate(a, timeZone)) === dateKey(toCalendarDate(b, timeZone));
}
