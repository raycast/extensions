import { websiteUrl } from "./validation";
import { Appearance, dayBounds, renderGrid } from "./timeline";
import { MarketStatus, getStatus, intervalsBetween, parseKey } from "./schedule";
import {
  HourFormat,
  addDays,
  dateKey,
  formatClock,
  parseHHMM,
  sameDay,
  shortDay,
  toCalendarDate,
  weekdayOf,
  weekdayShort,
  zonedTimeToDate,
} from "./time";
import { CalendarData, EarlyClose, Market } from "./types";

export function selectDataVersion<T extends { version: number }>(remote: T | undefined, bundled: T): T {
  return remote && remote.version >= bundled.version ? remote : bundled;
}

/** A market with its calendar and its status at some moment. */
export interface MarketEntry {
  market: Market;
  calendar: CalendarData | undefined;
  status: MarketStatus;
}

/** The markets in `ids`, in that order. */
export function marketsById(ids: string[], markets: Market[]): Market[] {
  const byId = new Map(markets.map((m) => [m.id, m]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export function toEntries(markets: Market[], calendars: Record<string, CalendarData>, at: Date): MarketEntry[] {
  return markets.map((market) => {
    const calendar = calendars[market.calendar];
    return { market, calendar, status: getStatus(market, calendar, at) };
  });
}

export const isOpen = (status: MarketStatus) => status.kind === "regular";
export const isExtended = (status: MarketStatus) => ["pre", "post", "overnight"].includes(status.kind);

export type Region = "americas" | "emea" | "apac";

export const REGIONS: { value: Region; title: string }[] = [
  { value: "americas", title: "Americas" },
  { value: "emea", title: "Europe & Africa" },
  { value: "apac", title: "Asia-Pacific" },
];

export function regionOf(market: Market): Region {
  if (market.timeZone.startsWith("America/")) return "americas";
  if (market.timeZone.startsWith("Europe/") || market.timeZone.startsWith("Africa/")) return "emea";
  return "apac";
}

/** The exchange's site, or a web search for it when the data has none. */
export function websiteOf(market: Market): string {
  return websiteUrl(market.website)?.href ?? `https://www.google.com/search?q=${encodeURIComponent(market.name)}`;
}

/** "nyse.com", or a hint that the link searches the web. */
export function websiteLabel(market: Market): string {
  return websiteUrl(market.website)?.host.replace(/^www\./, "") ?? "Search the web";
}

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Monday to Friday", "Sunday to Thursday" */
function tradingWeek(market: Market): string {
  const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => !market.weekend.includes(d));
  if (days.length === 0) return "";
  // Start after the weekend so a Sunday–Thursday week reads in order.
  const first = days.find((d) => market.weekend.includes((d + 6) % 7)) ?? days[0];
  const last = days.find((d) => market.weekend.includes((d + 1) % 7)) ?? days[days.length - 1];
  return `${WEEKDAY_NAMES[first]} to ${WEEKDAY_NAMES[last]}`;
}

/** "Regular trading runs 09:30–16:00 EST, Monday to Friday, with a lunch break 11:30–12:30." */
export function describeSessions(market: Market, zone: string): string {
  const regular = market.sessions.filter((s) => s.kind === "regular");
  if (regular.length === 0) return "";
  const first = regular[0];
  const last = regular[regular.length - 1];
  let text = `Regular trading runs ${first.start}–${last.end} ${zone}, ${tradingWeek(market)}`;
  if (regular.length > 1) text += `, with a break ${first.end}–${regular[1].start}`;
  const extended = market.sessions.filter((s) => s.kind !== "regular").map((s) => s.label?.toLowerCase() ?? s.kind);
  if (extended.length) text += `. Also ${extended.join(", ")}`;
  return `${text}.`;
}

// ---------- holidays across markets ----------

export interface HolidayGroup {
  /** Exchange date for full closures, viewer date for timed early closes. */
  date: string;
  name: string;
  type: "closed" | "early";
  markets: { market: Market; close?: Date }[];
}

/** Include every affected exchange, even when the holiday was found outside the favorites. */
export function holidayTimelineIds(group: HolidayGroup, favorites: string[]): string[] {
  return [...new Set([...group.markets.map(({ market }) => market.id), ...favorites])];
}

/** The day `key` as a Date at noon UTC, for labels that don't depend on a zone. */
export function keyToDate(key: string): Date {
  const { year, month, day } = parseKey(key);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

export const keyLabel = (key: string) => shortDay(keyToDate(key), "UTC");

export const HOLIDAY_HORIZON_DAYS = 90;

function closeInstant(market: Market, early: EarlyClose): Date {
  const { hour, minute } = parseHHMM(early.close);
  return zonedTimeToDate(parseKey(early.date), hour, minute, market.timeZone);
}

/** Check each exchange year in the window, including a partially covered new year. */
export function hasHolidayCoverage(
  calendar: CalendarData | undefined,
  market: Market,
  now: Date,
  days: number,
): boolean {
  const today = toCalendarDate(now, market.timeZone);
  const endYear = addDays(today, days).year;
  for (let year = today.year; year <= endYear; year++) {
    if (!calendar?.completeYears?.includes(year)) return false;
  }
  return true;
}

/** Both exchange detail views use the same selection, date convention and coverage warning. */
export function closureSummary(market: Market, calendar: CalendarData | undefined, now: Date) {
  const today = dateKey(toCalendarDate(now, market.timeZone));
  const holidays = (calendar?.holidays ?? [])
    .filter((h) => h.date >= today && !market.weekend.includes(weekdayOf(parseKey(h.date))))
    .slice(0, 3);
  const early = calendar?.earlyCloses.find((e) => e.date >= today && closeInstant(market, e) >= now);
  const earlyClose = early && { name: early.name, at: closeInstant(market, early) };
  const complete =
    hasHolidayCoverage(calendar, market, now, HOLIDAY_HORIZON_DAYS) &&
    [...holidays, ...(early ? [early] : [])].every((h) => calendar?.completeYears?.includes(parseKey(h.date).year));
  return { holidays, earlyClose, complete };
}

/** Holidays and early closes of `markets` within `days` days, one group per date and name, soonest first. */
export function holidayGroups(
  markets: Market[],
  calendars: Record<string, CalendarData>,
  now: Date,
  days: number,
  localTimeZone: string,
): HolidayGroup[] {
  const localToday = toCalendarDate(now, localTimeZone);
  const localEnd = dateKey(addDays(localToday, days));
  const groups = new Map<string, HolidayGroup>();
  const add = (date: string, name: string, type: HolidayGroup["type"], market: Market, close?: Date) => {
    const id = `${date}|${name}|${type}`;
    const group = groups.get(id) ?? { date, name, type, markets: [] };
    group.markets.push({ market, close });
    groups.set(id, group);
  };

  for (const market of markets) {
    const calendar = calendars[market.calendar];
    if (!calendar) continue;
    const from = dateKey(toCalendarDate(now, market.timeZone));
    const to = dateKey(addDays(toCalendarDate(now, market.timeZone), days));
    for (const h of calendar.holidays) {
      if (h.date < from || h.date > to) continue;
      if (market.weekend.includes(weekdayOf(parseKey(h.date)))) continue;
      add(h.date, h.name, "closed", market);
    }
    for (const e of calendar.earlyCloses) {
      const close = closeInstant(market, e);
      const localDate = dateKey(toCalendarDate(close, localTimeZone));
      if (close < now || localDate > localEnd) continue;
      add(localDate, e.name, "early", market, close);
    }
  }

  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

/** Whole days from today (in the user's zone) to a market-local date. */
export function daysUntil(key: string, now: Date, localTimeZone: string): number {
  const today = toCalendarDate(now, localTimeZone);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const { year, month, day } = parseKey(key);
  return Math.round((Date.UTC(year, month - 1, day) - todayUtc) / 86400000);
}

export function inDays(days: number): string {
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

/** "Mon 28 Dec · 20:00" in the user's zone. */
export function dayAndClock(date: Date, hourFormat: HourFormat, timeZone: string): string {
  return `${shortDay(date, timeZone)} · ${formatClock(date, hourFormat, timeZone)}`;
}

/** "20:00" when `date` is on the same day as `ref`, else "Mon 28 Dec · 20:00". */
export function clockOrDay(date: Date, ref: Date, hourFormat: HourFormat, timeZone: string): string {
  return sameDay(date, ref, timeZone)
    ? formatClock(date, hourFormat, timeZone)
    : dayAndClock(date, hourFormat, timeZone);
}

/** One market's sessions across the user's day, as the single-row bar under "Today". */
export function todayBarSvg(
  market: Market,
  calendar: CalendarData | undefined,
  now: Date,
  options: { localTimeZone: string; appearance: Appearance; hourFormat: HourFormat; width?: number; legend?: boolean },
): string {
  const { localTimeZone } = options;
  const { start, end } = dayBounds(now, localTimeZone);
  return renderGrid({
    ...options,
    rows: [
      {
        label: weekdayShort(now, localTimeZone).toUpperCase(),
        intervals: intervalsBetween(market, calendar, start, end),
      },
    ],
    now,
    marks: true,
  });
}
