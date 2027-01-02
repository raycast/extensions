export type HourCycle = "h12" | "h23";

const DAY_MS = 24 * 60 * 60 * 1000;

const dateTimeFormats = new Map<string, Intl.DateTimeFormat>();
const relativeTimeFormats = new Map<string, Intl.RelativeTimeFormat>();

function dateTimeFormat(locale: string | undefined, options: Intl.DateTimeFormatOptions) {
  const key = [
    locale ?? "",
    options.timeZone,
    options.year,
    options.month,
    options.day,
    options.weekday,
    options.hour,
    options.minute,
    options.hourCycle,
  ].join("|");
  const cached = dateTimeFormats.get(key);
  if (cached) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat(locale, options);
  dateTimeFormats.set(key, formatter);
  return formatter;
}

function relativeTimeFormat(locale?: string) {
  const key = locale ?? "";
  const cached = relativeTimeFormats.get(key);
  if (cached) {
    return cached;
  }
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  relativeTimeFormats.set(key, formatter);
  return formatter;
}

let calendarStamp = Number.NaN;
const calendarDates = new Map<string, number>();

function calendarDate(date: Date, timeZone: string) {
  const stamp = date.getTime();
  if (stamp !== calendarStamp) {
    calendarDates.clear();
    calendarStamp = stamp;
  }
  const cached = calendarDates.get(timeZone);
  if (cached !== undefined) {
    return cached;
  }
  const parts = dateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" })
    .formatToParts(date)
    .reduce<Record<string, number>>((values, part) => ({ ...values, [part.type]: Number(part.value) }), {});
  const value = Date.UTC(parts.year, parts.month - 1, parts.day);
  calendarDates.set(timeZone, value);
  return value;
}

export function relativeDay(now: Date, timeZone: string, localTimeZone: string) {
  return Math.round((calendarDate(now, timeZone) - calendarDate(now, localTimeZone)) / DAY_MS);
}

export function formatRelativeDay(days: number, locale?: string) {
  const text = relativeTimeFormat(locale).format(days, "day");
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

export function formatTime(date: Date, timeZone: string, hourCycle: HourCycle, locale?: string) {
  return dateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit", hourCycle }).format(date);
}

export function formatFullDate(date: Date, timeZone: string, locale?: string) {
  return dateTimeFormat(locale, { timeZone, weekday: "long", day: "numeric", month: "long" }).format(date);
}

export function readClock(now: Date, timeZone: string, localTimeZone: string, hourCycle: HourCycle, locale?: string) {
  return {
    relativeDay: formatRelativeDay(relativeDay(now, timeZone, localTimeZone), locale),
    time: formatTime(now, timeZone, hourCycle, locale),
    fullDate: formatFullDate(now, timeZone, locale),
  };
}
