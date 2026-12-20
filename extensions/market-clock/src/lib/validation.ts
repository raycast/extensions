import { HolidaysFile, MarketsFile } from "./types";

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const clock = (value: unknown) => text(value) && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
function date(value: unknown) {
  if (!text(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) && instant.toISOString().startsWith(value);
}

export function websiteUrl(value: unknown): URL | undefined {
  if (!text(value) || !/^https:\/\//i.test(value)) return;
  try {
    const url = new URL(value);
    if (url.hostname && !url.username && !url.password) return url;
  } catch {
    return undefined;
  }
}

function zone(value: unknown) {
  if (!text(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function isMarketsFile(file: unknown): file is MarketsFile {
  return (
    object(file) &&
    Number.isInteger(file.version) &&
    Array.isArray(file.markets) &&
    file.markets.length > 0 &&
    file.markets.every(
      (m: unknown) =>
        object(m) &&
        [m.id, m.name, m.shortName, m.city, m.country, m.flag, m.calendar].every(text) &&
        zone(m.timeZone) &&
        (m.website === undefined || !!websiteUrl(m.website)) &&
        Array.isArray(m.weekend) &&
        m.weekend.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) &&
        Array.isArray(m.sessions) &&
        m.sessions.length > 0 &&
        m.sessions.every(
          (s: unknown) =>
            object(s) &&
            text(s.kind) &&
            ["pre", "regular", "post", "overnight"].includes(s.kind) &&
            (s.firstTradingDate === undefined || date(s.firstTradingDate)) &&
            clock(s.start) &&
            clock(s.end) &&
            (s.startDayOffset === undefined || s.startDayOffset === -1 || s.startDayOffset === 0) &&
            (s.label === undefined || text(s.label)),
        ),
    )
  );
}

export function isHolidaysFile(file: unknown): file is HolidaysFile {
  return (
    object(file) &&
    Number.isInteger(file.version) &&
    date(file.generatedAt) &&
    Array.isArray(file.years) &&
    file.years.every(Number.isInteger) &&
    object(file.calendars) &&
    Object.keys(file.calendars).length > 0 &&
    Object.values(file.calendars).every(
      (c) =>
        object(c) &&
        Array.isArray(c.completeYears) &&
        c.completeYears.every(Number.isInteger) &&
        Array.isArray(c.holidays) &&
        c.holidays.every((h) => object(h) && text(h.name) && date(h.date)) &&
        Array.isArray(c.earlyCloses) &&
        c.earlyCloses.every((e) => object(e) && text(e.name) && date(e.date) && clock(e.close)),
    )
  );
}
