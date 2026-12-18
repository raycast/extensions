export type HourCycle = "h12" | "h23";

const DAY_MS = 24 * 60 * 60 * 1000;

function calendarDate(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" })
    .formatToParts(date)
    .reduce<Record<string, number>>((values, part) => ({ ...values, [part.type]: Number(part.value) }), {});
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

export function relativeDay(now: Date, timeZone: string, localTimeZone: string) {
  return Math.round((calendarDate(now, timeZone) - calendarDate(now, localTimeZone)) / DAY_MS);
}

export function formatRelativeDay(days: number, locale?: string) {
  const text = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(days, "day");
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

export function formatTime(date: Date, timeZone: string, hourCycle: HourCycle, locale?: string) {
  return new Intl.DateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit", hourCycle }).format(date);
}

export function formatFullDate(date: Date, timeZone: string, locale?: string) {
  return new Intl.DateTimeFormat(locale, { timeZone, weekday: "long", day: "numeric", month: "long" }).format(date);
}

export function readClock(now: Date, timeZone: string, localTimeZone: string, hourCycle: HourCycle, locale?: string) {
  return {
    relativeDay: formatRelativeDay(relativeDay(now, timeZone, localTimeZone), locale),
    time: formatTime(now, timeZone, hourCycle, locale),
    fullDate: formatFullDate(now, timeZone, locale),
  };
}
