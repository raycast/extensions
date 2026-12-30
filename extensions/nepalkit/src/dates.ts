import {
  addDays,
  daysBetween,
  FIRST_YEAR,
  format,
  formatNumeric,
  LAST_YEAR,
  LONG_WEEKDAY_NAMES,
  parse,
  SHORT_WEEKDAY_NAMES,
  toBikramSambat,
  toGregorian,
  toLatinDigits,
  today,
  weekday,
} from "nepalkit";
import type { BikramSambatDate } from "nepalkit";
import { FESTIVAL_YEARS, festivals, isNationwideHoliday, PUBLIC_HOLIDAY_YEARS } from "nepalkit/holidays";
import type { Festival } from "nepalkit/holidays";

const GREGORIAN_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const GREGORIAN_FORMS = [
  /^(?<year>\d{4})([-/.])(?<month>\d{1,2})\2(?<day>\d{1,2})$/,
  /^(?:(?<name>[a-z]+), )?(?<day>\d{1,2}) (?<month>[a-z]+) (?<year>\d{4})$/,
  /^(?<year>\d{4}) (?<month>[a-z]+) (?<day>\d{1,2})$/,
];

const RELATIVE_DAYS = new Map([
  ["today", 0],
  ["tomorrow", 1],
  ["yesterday", -1],
  ["आज", 0],
  ["भोलि", 1],
  ["हिजो", -1],
]);

export interface Conversion {
  readonly to: "Gregorian" | "Bikram Sambat";
  readonly bikramSambat: BikramSambatDate;
  /** The date as it was read. */
  readonly source: string;
  readonly result: string;
  /** The result as "2083-10-01". */
  readonly numeric: string;
}

function gregorianMonth(text: string): number {
  if (/^\d/.test(text)) return Number(text);
  const isName = (name: string) =>
    text === name || text === name.slice(0, 3) || (text === "sept" && name === "september");
  return GREGORIAN_MONTHS.findIndex((name) => isName(name.toLowerCase())) + 1;
}

function parseGregorian(text: string): BikramSambatDate | undefined {
  const parts = GREGORIAN_FORMS.map((form) => form.exec(text)?.groups).find(Boolean);
  if (!parts) return undefined;
  const date = ifValid(() =>
    toBikramSambat({ year: Number(parts.year), month: gregorianMonth(parts.month), day: Number(parts.day) }),
  );
  if (!date || !parts.name) return date;
  const names = [LONG_WEEKDAY_NAMES, SHORT_WEEKDAY_NAMES].map(({ en }) => en[weekday(date)].toLowerCase());
  return names.includes(parts.name) ? date : undefined;
}

/** nepalkit throws a RangeError for text that isn't a date and for dates outside its table. */
export function ifValid<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}

export function formatBikramSambat(date: BikramSambatDate): string {
  return format(date, { weekday: "long" });
}

export function formatGregorian(date: BikramSambatDate): string {
  const { year, month, day } = toGregorian(date);
  return `${LONG_WEEKDAY_NAMES.en[weekday(date)]}, ${day} ${GREGORIAN_MONTHS[month - 1]} ${year}`;
}

/** Such as "30 Dec", to go beside a Nepali date. */
export function formatShortGregorian(date: BikramSambatDate): string {
  const { month, day } = toGregorian(date);
  return `${day} ${GREGORIAN_MONTHS[month - 1].slice(0, 3)}`;
}

/** Such as "१ माघ २०८३". */
export function formatInNepali(date: BikramSambatDate): string {
  return format(date, { digits: "devanagari", names: "ne" });
}

function conversionToGregorian(date: BikramSambatDate): Conversion {
  const { year, month, day } = toGregorian(date);
  return {
    to: "Gregorian",
    bikramSambat: date,
    source: formatBikramSambat(date),
    result: formatGregorian(date),
    numeric: [year, month, day].map((part) => String(part).padStart(2, "0")).join("-"),
  };
}

function conversionToBikramSambat(date: BikramSambatDate): Conversion {
  return {
    to: "Bikram Sambat",
    bikramSambat: date,
    source: formatGregorian(date),
    result: formatBikramSambat(date),
    numeric: formatNumeric(date),
  };
}

/** The text in a form that `parse` and `parseGregorian` read, such as "1 magh 2083". The year can still be missing. */
function normalize(input: string): string {
  return toLatinDigits(input)
    .normalize("NFC")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(\d)(?:st|nd|rd|th)\b/, "$1")
    .replace(/\bmarga?\b/, "mangsir")
    .replace(/([a-z])\.(?= )/, "$1") // "jan. 15"
    .replace(/, ?(?=\d{4}$)/, " ") // "magh 1, 2083"
    .replace(/^((?:[\p{L}\p{M}]+,? )?)([\p{L}\p{M}]+) (\d{1,2})(?= \d{4}$|$)/u, "$1$3 $2") // "friday, magh 1"
    .replace(/^([\p{L}\p{M}]+) (?=\d{1,2} \p{L})/u, "$1, ") // "friday 1 magh"
    .replace(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/, (_, first, separator, second, year) =>
      (Number(second) > 12 ? [year, first, second] : [year, second, first]).join(separator),
    );
}

/**
 * Every reading of the text, the nearest to today first. "2000-01-15" is a date in both calendars, so it has two.
 * `now` is null when today is past the last year in the table.
 */
export function convert(input: string, now = ifValid(() => today()) ?? null): Conversion[] {
  const text = normalize(input);
  const distance = (date: BikramSambatDate) => (now ? Math.abs(daysBetween(now, date)) : 0);
  const days = RELATIVE_DAYS.get(text);
  if (days !== undefined) {
    const date = now && ifValid(() => addDays(now, days));
    return date ? [conversionToBikramSambat(date), conversionToGregorian(date)] : [];
  }

  const read = (parseDate: (text: string) => BikramSambatDate | undefined, thisYear: number | undefined) => {
    const lacksYear = /^(?:\S+, )?\d{1,2} \p{L}[^\s\d]*$/u.test(text);
    if (!lacksYear || !thisYear) return parseDate(text);
    // The nearest one can be many years away, such as 29 February or 32 Bhadra.
    const span = LAST_YEAR - FIRST_YEAR;
    return Array.from({ length: 2 * span + 1 }, (_, i) => parseDate(`${text} ${thisYear - span + i}`))
      .filter((date) => date !== undefined)
      .sort((a, b) => distance(a) - distance(b))[0];
  };
  const bikramSambat = read((text) => ifValid(() => parse(text)), now?.year);
  const gregorian = read(parseGregorian, now ? toGregorian(now).year : undefined);
  return [
    ...(bikramSambat ? [conversionToGregorian(bikramSambat)] : []),
    ...(gregorian ? [conversionToBikramSambat(gregorian)] : []),
  ].sort((a, b) => distance(a.bikramSambat) - distance(b.bikramSambat));
}

export interface UpcomingFestival extends Festival {
  readonly daysAway: number;
  readonly isPublicHoliday: boolean;
}

export function upcomingFestivals(from: BikramSambatDate): UpcomingFestival[] {
  return FESTIVAL_YEARS.flatMap((year) => festivals(year))
    .map((festival) => ({
      ...festival,
      daysAway: daysBetween(from, festival.date),
      isPublicHoliday: PUBLIC_HOLIDAY_YEARS.includes(festival.date.year) && isNationwideHoliday(festival.date),
    }))
    .filter(({ daysAway }) => daysAway >= 0);
}

export function relativeDay(daysAway: number): string {
  if (daysAway === 0) return "Today";
  if (daysAway === 1) return "Tomorrow";
  return `In ${daysAway} days`;
}
