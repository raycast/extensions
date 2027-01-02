import { faker as fakerEN } from "@faker-js/faker/locale/en";
import { normalizeCount } from "../../params";
import { joinLines } from "../../types";

export type FakeDateTimeField =
  "date" | "time12" | "time24" | "timezone" | "weekdayShort" | "weekdayLong" | "monthShort" | "monthLong" | "calendar";

export interface FakeDateTimeOptions {
  startDate?: string;
  endDate?: string;
  excludeWeekdays?: string;
}

const MS_PER_DAY = 86_400_000;
const DEFAULT_RANGE_START_DAY = Math.floor(Date.UTC(2000, 0, 1) / MS_PER_DAY);
const DEFAULT_RANGE_END_DAY = Math.floor(Date.UTC(2030, 11, 31) / MS_PER_DAY);

const WEEKDAY_NAME_MAP: Record<string, number> = {
  "0": 0,
  sun: 0,
  sunday: 0,
  "1": 1,
  mon: 1,
  monday: 1,
  "2": 2,
  tue: 2,
  tues: 2,
  tuesday: 2,
  "3": 3,
  wed: 3,
  wednesday: 3,
  "4": 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  "5": 5,
  fri: 5,
  friday: 5,
  "6": 6,
  sat: 6,
  saturday: 6,
};

const WEEKDAY_SHORT_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEKDAY_LONG_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const MONTH_SHORT_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const MONTH_LONG_NAMES = [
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
] as const;

function parseUtcDay(raw: string, label: string): number {
  const trimmed = raw.trim();
  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoDateMatch) {
    const year = Number(isoDateMatch[1]);
    const month = Number(isoDateMatch[2]);
    const day = Number(isoDateMatch[3]);
    const ms = Date.UTC(year, month - 1, day);
    const check = new Date(ms);
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
      throw new Error(`Invalid ${label}: "${trimmed}".`);
    }
    return Math.floor(ms / MS_PER_DAY);
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid ${label}: "${trimmed}". Use YYYY-MM-DD format.`);
  }
  return Math.floor(parsed / MS_PER_DAY);
}

function parseExcludedWeekdays(raw: string | undefined): Set<number> {
  const excluded = new Set<number>();
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    return excluded;
  }
  const tokens = trimmed.split(/[,\s]+/).filter(Boolean);
  for (const token of tokens) {
    const dow = WEEKDAY_NAME_MAP[token.toLowerCase()];
    if (dow === undefined) {
      throw new Error(`Invalid weekday "${token}". Use names (e.g. sat,sun) or numbers (0=Sun..6=Sat).`);
    }
    excluded.add(dow);
  }
  if (excluded.size >= 7) {
    throw new Error("At least one weekday must be allowed (cannot exclude all 7 days).");
  }
  return excluded;
}

interface DateSampler {
  startDay: number;
  startDow: number;
  allowedPerWeek: number;
  totalValid: number;
  excluded: Set<number>;
}

function buildDateSampler(options: FakeDateTimeOptions): DateSampler | null {
  const hasStart = (options.startDate?.trim() ?? "") !== "";
  const hasEnd = (options.endDate?.trim() ?? "") !== "";
  const excluded = parseExcludedWeekdays(options.excludeWeekdays);

  if (!hasStart && !hasEnd && excluded.size === 0) {
    return null;
  }

  let startDay: number;
  let endDay: number;
  if (hasStart && hasEnd) {
    startDay = parseUtcDay(options.startDate!, "start date");
    endDay = parseUtcDay(options.endDate!, "end date");
  } else if (hasStart) {
    startDay = parseUtcDay(options.startDate!, "start date");
    endDay = Math.max(startDay + 365, DEFAULT_RANGE_END_DAY);
  } else if (hasEnd) {
    endDay = parseUtcDay(options.endDate!, "end date");
    startDay = Math.min(endDay - 365, DEFAULT_RANGE_START_DAY);
  } else {
    startDay = DEFAULT_RANGE_START_DAY;
    endDay = DEFAULT_RANGE_END_DAY;
  }

  if (startDay > endDay) {
    throw new Error("Start date must be on or before end date.");
  }

  const totalDays = endDay - startDay + 1;
  // 1970-01-01 (day 0) was a Thursday (4).
  const startDow = (((startDay + 4) % 7) + 7) % 7;
  const allowedPerWeek = 7 - excluded.size;
  const fullWeeks = Math.floor(totalDays / 7);
  const rem = totalDays % 7;
  let remAllowed = 0;
  for (let r = 0; r < rem; r++) {
    if (!excluded.has((startDow + r) % 7)) {
      remAllowed++;
    }
  }
  const totalValid = fullWeeks * allowedPerWeek + remAllowed;
  if (totalValid <= 0) {
    throw new Error("No valid days remain in the selected date range after excluding weekdays.");
  }
  return { startDay, startDow, allowedPerWeek, totalValid, excluded };
}

function sampleDateFromRange(sampler: DateSampler): Date {
  const k = Math.floor(Math.random() * sampler.totalValid);
  const weekIdx = Math.floor(k / sampler.allowedPerWeek);
  let targetInWeek = k % sampler.allowedPerWeek;
  let chosenOff = 0;
  for (let off = 0; off < 7; off++) {
    if (!sampler.excluded.has((sampler.startDow + off) % 7)) {
      if (targetInWeek === 0) {
        chosenOff = off;
        break;
      }
      targetInWeek--;
    }
  }
  const chosenDay = sampler.startDay + weekIdx * 7 + chosenOff;
  return new Date(chosenDay * MS_PER_DAY);
}

let _time12Formatter: Intl.DateTimeFormat | undefined;
let _monthNameFormatter: Intl.DateTimeFormat | undefined;

function getTime12Formatter(): Intl.DateTimeFormat {
  return (_time12Formatter ??= new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZone: "UTC",
  }));
}

function getMonthNameFormatter(): Intl.DateTimeFormat {
  return (_monthNameFormatter ??= new Intl.DateTimeFormat("en-US", {
    month: "long",
    timeZone: "UTC",
  }));
}

function formatAsciiCalendar(date: Date): string {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const monthName = getMonthNameFormatter().format(new Date(Date.UTC(year, month, 1)));
  const header = "Su Mo Tu We Th Fr Sa";
  const rawTitle = `${monthName} ${year}`;
  const leftPad = Math.max(0, Math.floor((header.length - rawTitle.length) / 2));
  const titleLine = " ".repeat(leftPad) + rawTitle;

  const firstDay = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const cells: string[] = [];
  for (let i = 0; i < firstDay; i++) {
    cells.push("  ");
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(String(day).padStart(2, " "));
  }

  const lines = [titleLine, header];
  for (let i = 0; i < cells.length; i += 7) {
    lines.push(cells.slice(i, i + 7).join(" "));
  }
  return joinLines(lines);
}

export function generateFakeDateTime(
  field: FakeDateTimeField,
  count: number,
  options: FakeDateTimeOptions = {},
): string {
  const n = normalizeCount(count);
  const sampler = buildDateSampler(options);
  const pickDate = () => (sampler ? sampleDateFromRange(sampler) : fakerEN.date.anytime());

  if (field === "calendar") {
    return Array.from({ length: n }, () => formatAsciiCalendar(pickDate())).join("\n\n");
  }
  return joinLines(
    Array.from({ length: n }, () => {
      switch (field) {
        case "date":
          return pickDate().toISOString().slice(0, 10);
        case "time12":
          return getTime12Formatter().format(fakerEN.date.anytime());
        case "time24":
          return fakerEN.date.anytime().toISOString().slice(11, 19);
        case "timezone":
          return fakerEN.location.timeZone();
        case "weekdayShort":
          return sampler ? WEEKDAY_SHORT_NAMES[pickDate().getUTCDay()] : fakerEN.date.weekday({ abbreviated: true });
        case "weekdayLong":
          return sampler ? WEEKDAY_LONG_NAMES[pickDate().getUTCDay()] : fakerEN.date.weekday();
        case "monthShort":
          return sampler ? MONTH_SHORT_NAMES[pickDate().getUTCMonth()] : fakerEN.date.month({ abbreviated: true });
        case "monthLong":
          return sampler ? MONTH_LONG_NAMES[pickDate().getUTCMonth()] : fakerEN.date.month();
        default:
          throw new Error(`Unknown date/time field: "${String(field)}".`);
      }
    }),
  );
}
