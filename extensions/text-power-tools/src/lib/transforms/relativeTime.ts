import { normalizeLocale } from "../text";
import { ExecutionResult, TransformSettings, joinLines, splitLinesPreserveEmpty } from "../types";

export type RelativeTimeDirection = "auto" | "toAbsolute" | "toRelative";
export type AbsoluteOutputFormat = "smart" | "time" | "date" | "datetime" | "iso" | "unixSeconds";
export type RelativeOutputStyle = "descriptive" | "natural" | "detailed";

const MS_PER_SECOND = 1_000;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const WEEKDAY_INDEX: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

type RelativeUnit = "ms" | "second" | "minute" | "hour" | "day" | "week" | "month" | "year";

const UNIT_ALIAS: Record<string, RelativeUnit> = {
  ms: "ms",
  msec: "ms",
  msecs: "ms",
  millisecond: "ms",
  milliseconds: "ms",
  s: "second",
  sec: "second",
  secs: "second",
  second: "second",
  seconds: "second",
  m: "minute",
  min: "minute",
  mins: "minute",
  minute: "minute",
  minutes: "minute",
  h: "hour",
  hr: "hour",
  hrs: "hour",
  hour: "hour",
  hours: "hour",
  d: "day",
  day: "day",
  days: "day",
  w: "week",
  wk: "week",
  wks: "week",
  week: "week",
  weeks: "week",
  mo: "month",
  mos: "month",
  month: "month",
  months: "month",
  y: "year",
  yr: "year",
  yrs: "year",
  year: "year",
  years: "year",
};

const REL_PART_REGEX =
  /(\d+(?:\.\d+)?|\ban?\b)\s*(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|months?|mos?|years?|yrs?|y)\b/gi;

const TIME_ONLY_REGEX = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i;
const MONTH_DAY_REGEX =
  /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?$/i;
const DAY_MONTH_REGEX =
  /^(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i;
const MONTH_DAY_YEAR_REGEX =
  /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i;
const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const SLASH_DATE_ONLY_REGEX = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const UNIX_SECONDS_REGEX = /^\d{10}$/;
const UNIX_MS_REGEX = /^\d{13}$/;

interface ParsedRelative {
  date: Date;
  granularity: "subday" | "day";
}

interface ParsedAbsolute {
  date: Date;
  dateOnly: boolean;
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function pluralize(count: number, singular: string): string {
  return `${count} ${count === 1 ? singular : `${singular}s`}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function applyRelativePart(date: Date, amount: number, unit: RelativeUnit, sign: 1 | -1): void {
  const delta = amount * sign;
  switch (unit) {
    case "year":
      if (Number.isInteger(delta)) {
        date.setFullYear(date.getFullYear() + delta);
      } else {
        date.setTime(date.getTime() + delta * 365 * MS_PER_DAY);
      }
      break;
    case "month":
      if (Number.isInteger(delta)) {
        date.setMonth(date.getMonth() + delta);
      } else {
        date.setTime(date.getTime() + delta * 30 * MS_PER_DAY);
      }
      break;
    case "week":
      date.setTime(date.getTime() + delta * 7 * MS_PER_DAY);
      break;
    case "day":
      date.setTime(date.getTime() + delta * MS_PER_DAY);
      break;
    case "hour":
      date.setTime(date.getTime() + delta * MS_PER_HOUR);
      break;
    case "minute":
      date.setTime(date.getTime() + delta * MS_PER_MINUTE);
      break;
    case "second":
      date.setTime(date.getTime() + delta * MS_PER_SECOND);
      break;
    case "ms":
      date.setTime(date.getTime() + delta);
      break;
  }
}

export function parseRelativeExpression(raw: string, now: Date): ParsedRelative | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!text) {
    return null;
  }

  if (text === "now") {
    return { date: new Date(now.getTime()), granularity: "subday" };
  }
  if (text === "today") {
    return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate()), granularity: "day" };
  }
  if (text === "yesterday") {
    return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1), granularity: "day" };
  }
  if (text === "tomorrow") {
    return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), granularity: "day" };
  }
  if (text === "day before yesterday") {
    return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2), granularity: "day" };
  }
  if (text === "day after tomorrow") {
    return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2), granularity: "day" };
  }

  const nextLastMatch =
    /^(next|last)\s+(week|month|year|sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)$/.exec(
      text,
    );
  if (nextLastMatch) {
    const sign: 1 | -1 = nextLastMatch[1] === "next" ? 1 : -1;
    const target = nextLastMatch[2];
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (target === "week") {
      base.setDate(base.getDate() + 7 * sign);
      return { date: base, granularity: "day" };
    }
    if (target === "month") {
      base.setMonth(base.getMonth() + sign);
      return { date: base, granularity: "day" };
    }
    if (target === "year") {
      base.setFullYear(base.getFullYear() + sign);
      return { date: base, granularity: "day" };
    }
    const weekday = WEEKDAY_INDEX[target];
    if (weekday !== undefined) {
      let diff = (weekday - base.getDay() + 7) % 7;
      if (sign === 1) {
        diff = diff === 0 ? 7 : diff;
        base.setDate(base.getDate() + diff);
      } else {
        diff = (base.getDay() - weekday + 7) % 7;
        diff = diff === 0 ? 7 : diff;
        base.setDate(base.getDate() - diff);
      }
      return { date: base, granularity: "day" };
    }
  }

  let sign: 1 | -1 | null = null;
  let body = text;

  if (body.startsWith("in ")) {
    sign = 1;
    body = body.slice(3).trim();
  } else if (body.startsWith("after ")) {
    sign = 1;
    body = body.slice(6).trim();
  } else if (body.endsWith(" from now")) {
    sign = 1;
    body = body.slice(0, -9).trim();
  } else if (body.endsWith(" later")) {
    sign = 1;
    body = body.slice(0, -6).trim();
  } else if (body.endsWith(" ago")) {
    sign = -1;
    body = body.slice(0, -4).trim();
  } else if (body.endsWith(" earlier")) {
    sign = -1;
    body = body.slice(0, -8).trim();
  } else if (body.endsWith(" before")) {
    sign = -1;
    body = body.slice(0, -7).trim();
  } else if (body.startsWith("+")) {
    sign = 1;
    body = body.slice(1).trim();
  } else if (body.startsWith("-")) {
    sign = -1;
    body = body.slice(1).trim();
  }

  if (sign === null) {
    return null;
  }

  const result = new Date(now.getTime());
  let matchCount = 0;
  let hasSubday = false;
  let leftover = "";
  let lastIndex = 0;
  const regex = new RegExp(REL_PART_REGEX.source, REL_PART_REGEX.flags);

  for (const match of body.matchAll(regex)) {
    const start = match.index ?? 0;
    leftover += body.slice(lastIndex, start);
    lastIndex = start + match[0].length;
    const rawNum = match[1];
    const amount = rawNum === "a" || rawNum === "an" ? 1 : Number(rawNum);
    const unit = UNIT_ALIAS[match[2]];
    if (!Number.isFinite(amount) || !unit) {
      return null;
    }
    if (unit === "hour" || unit === "minute" || unit === "second" || unit === "ms") {
      hasSubday = true;
    }
    applyRelativePart(result, amount, unit, sign);
    matchCount += 1;
  }
  leftover += body.slice(lastIndex);

  if (matchCount === 0 || leftover.replace(/[\s,]+|\band\b/gi, "").length > 0) {
    return null;
  }

  return {
    date: result,
    granularity: hasSubday ? "subday" : "day",
  };
}

function buildValidLocalDate(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
    return null;
  }
  return date;
}

export function parseAbsoluteExpression(raw: string, now: Date): ParsedAbsolute | null {
  const text = raw.trim();
  if (!text) {
    return null;
  }

  if (UNIX_SECONDS_REGEX.test(text)) {
    return { date: new Date(Number(text) * 1000), dateOnly: false };
  }
  if (UNIX_MS_REGEX.test(text)) {
    return { date: new Date(Number(text)), dateOnly: false };
  }

  const timeMatch = TIME_ONLY_REGEX.exec(text);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2]);
    const second = timeMatch[3] ? Number(timeMatch[3]) : 0;
    const meridiem = timeMatch[4]?.toLowerCase();
    if (minute > 59 || second > 59) {
      return null;
    }
    if (meridiem) {
      if (hour < 1 || hour > 12) {
        return null;
      }
      if (meridiem === "pm" && hour < 12) {
        hour += 12;
      } else if (meridiem === "am" && hour === 12) {
        hour = 0;
      }
    } else if (hour > 23) {
      return null;
    }
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, second, 0);
    return { date, dateOnly: false };
  }

  const monthDayMatch = MONTH_DAY_REGEX.exec(text);
  if (monthDayMatch) {
    const month = MONTH_INDEX[monthDayMatch[1].toLowerCase()];
    const day = Number(monthDayMatch[2]);
    if (month === undefined) {
      return null;
    }
    let date = buildValidLocalDate(now.getFullYear(), month, day);
    if (!date) {
      return null;
    }
    if (startOfLocalDay(date) < startOfLocalDay(now)) {
      date = buildValidLocalDate(now.getFullYear() + 1, month, day);
      if (!date) {
        return null;
      }
    }
    return { date, dateOnly: true };
  }

  const dayMonthMatch = DAY_MONTH_REGEX.exec(text);
  if (dayMonthMatch) {
    const day = Number(dayMonthMatch[1]);
    const month = MONTH_INDEX[dayMonthMatch[2].toLowerCase()];
    if (month === undefined) {
      return null;
    }
    let date = buildValidLocalDate(now.getFullYear(), month, day);
    if (!date) {
      return null;
    }
    if (startOfLocalDay(date) < startOfLocalDay(now)) {
      date = buildValidLocalDate(now.getFullYear() + 1, month, day);
      if (!date) {
        return null;
      }
    }
    return { date, dateOnly: true };
  }

  const mdyMatch = MONTH_DAY_YEAR_REGEX.exec(text);
  if (mdyMatch) {
    const month = MONTH_INDEX[mdyMatch[1].toLowerCase()];
    const day = Number(mdyMatch[2]);
    const year = Number(mdyMatch[3]);
    if (month === undefined) {
      return null;
    }
    const date = buildValidLocalDate(year, month, day);
    return date ? { date, dateOnly: true } : null;
  }

  const isoDateMatch = ISO_DATE_ONLY_REGEX.exec(text);
  if (isoDateMatch) {
    const date = buildValidLocalDate(Number(isoDateMatch[1]), Number(isoDateMatch[2]) - 1, Number(isoDateMatch[3]));
    return date ? { date, dateOnly: true } : null;
  }

  const slashMatch = SLASH_DATE_ONLY_REGEX.exec(text);
  if (slashMatch) {
    const date = buildValidLocalDate(Number(slashMatch[3]), Number(slashMatch[1]) - 1, Number(slashMatch[2]));
    return date ? { date, dateOnly: true } : null;
  }

  // Fallback for full ISO timestamps, RFC 2822, etc. (avoid parsing bare short numbers)
  if (!/[-/:T\s]/.test(text)) {
    return null;
  }
  const timestamp = Date.parse(text);
  if (Number.isNaN(timestamp)) {
    return null;
  }
  return { date: new Date(timestamp), dateOnly: false };
}

function formatAbsoluteDate(
  date: Date,
  format: AbsoluteOutputFormat,
  granularity: "subday" | "day",
  now: Date,
  locale?: string,
): string {
  const loc = locale ?? "en-US";
  switch (format) {
    case "time":
      return new Intl.DateTimeFormat(loc, { hour: "numeric", minute: "2-digit" }).format(date);
    case "date":
      return new Intl.DateTimeFormat(loc, { month: "short", day: "numeric", year: "numeric" }).format(date);
    case "datetime":
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
    case "iso":
      return date.toISOString();
    case "unixSeconds":
      return String(Math.floor(date.getTime() / 1000));
    case "smart":
    default: {
      if (granularity === "subday" && isSameLocalDay(date, now)) {
        return new Intl.DateTimeFormat(loc, { hour: "numeric", minute: "2-digit" }).format(date);
      }
      if (granularity === "day") {
        return new Intl.DateTimeFormat(loc, { month: "short", day: "numeric", year: "numeric" }).format(date);
      }
      return new Intl.DateTimeFormat(loc, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
    }
  }
}

function formatDayDeltaDetailed(absDays: number): string {
  let rem = absDays;
  const parts: string[] = [];
  if (rem >= 365) {
    const years = Math.floor(rem / 365);
    rem %= 365;
    parts.push(pluralize(years, "year"));
  }
  if (rem >= 30) {
    const months = Math.floor(rem / 30);
    rem %= 30;
    parts.push(pluralize(months, "month"));
  }
  if (rem > 0 || parts.length === 0) {
    parts.push(pluralize(rem, "day"));
  }
  return parts.join(" ");
}

function formatMsDeltaDetailed(absMs: number): string {
  let rem = Math.round(absMs / 1000);
  const units: ReadonlyArray<[number, string]> = [
    [365 * 86_400, "year"],
    [86_400, "day"],
    [3_600, "hour"],
    [60, "minute"],
    [1, "second"],
  ];
  const parts: string[] = [];
  for (const [sec, name] of units) {
    if (rem >= sec) {
      const count = Math.floor(rem / sec);
      rem -= count * sec;
      parts.push(pluralize(count, name));
      if (parts.length === 2) {
        break;
      }
    }
  }
  return parts.join(" ");
}

function formatRelativeDelta(date: Date, dateOnly: boolean, style: RelativeOutputStyle, now: Date): string {
  if (dateOnly) {
    const diffDays = Math.round((startOfLocalDay(date) - startOfLocalDay(now)) / MS_PER_DAY);
    if (diffDays === 0) {
      return "today";
    }
    const future = diffDays > 0;
    const absDays = Math.abs(diffDays);
    if (style === "natural") {
      if (diffDays === 1) {
        return "tomorrow";
      }
      if (diffDays === -1) {
        return "yesterday";
      }
      return future ? `in ${pluralize(absDays, "day")}` : `${pluralize(absDays, "day")} ago`;
    }
    if (style === "detailed") {
      const label = formatDayDeltaDetailed(absDays);
      return future ? `${label} later` : `${label} ago`;
    }
    return future ? `${pluralize(absDays, "day")} later` : `${pluralize(absDays, "day")} ago`;
  }

  const diffMs = date.getTime() - now.getTime();
  const absMs = Math.abs(diffMs);
  if (absMs < MS_PER_SECOND) {
    return "now";
  }
  const future = diffMs > 0;

  if (style === "detailed") {
    const label = formatMsDeltaDetailed(absMs);
    return future ? `${label} later` : `${label} ago`;
  }

  let value: number;
  let unit: string;
  if (absMs >= 365 * MS_PER_DAY) {
    value = Math.round(absMs / (365 * MS_PER_DAY));
    unit = "year";
  } else if (absMs >= MS_PER_DAY) {
    value = Math.round(absMs / MS_PER_DAY);
    unit = "day";
  } else if (absMs >= MS_PER_HOUR) {
    value = Math.round(absMs / MS_PER_HOUR);
    unit = "hour";
  } else if (absMs >= MS_PER_MINUTE) {
    value = Math.round(absMs / MS_PER_MINUTE);
    unit = "minute";
  } else {
    value = Math.round(absMs / MS_PER_SECOND);
    unit = "second";
  }

  const phrase = pluralize(value, unit);
  if (style === "natural") {
    return future ? `in ${phrase}` : `${phrase} ago`;
  }
  return future ? `${phrase} later` : `${phrase} ago`;
}

function parseReferenceDate(raw: string): Date {
  const trimmed = raw.trim();
  const isoDateMatch = ISO_DATE_ONLY_REGEX.exec(trimmed);
  if (isoDateMatch) {
    const date = buildValidLocalDate(Number(isoDateMatch[1]), Number(isoDateMatch[2]) - 1, Number(isoDateMatch[3]));
    if (date) {
      return date;
    }
    throw new Error(`Invalid reference date: "${trimmed}". Use a valid ISO date or timestamp (e.g. 2025-01-10).`);
  }
  const parsed = parseAbsoluteExpression(trimmed, new Date());
  if (parsed) {
    return parsed.date;
  }
  throw new Error(`Invalid reference date: "${trimmed}". Use a valid ISO date or timestamp (e.g. 2025-01-10).`);
}

export function convertRelativeTime(
  input: string,
  options: {
    direction: RelativeTimeDirection;
    format: AbsoluteOutputFormat;
    style: RelativeOutputStyle;
    settings: TransformSettings;
    now?: Date;
    referenceDate?: string;
  },
): ExecutionResult {
  if (input === "") {
    return { output: "", message: "Empty input" };
  }

  const refRaw = options.referenceDate?.trim() ?? "";
  const now = options.now ?? (refRaw !== "" ? parseReferenceDate(refRaw) : new Date());
  const locale = normalizeLocale(options.settings.customLocale);
  let converted = 0;
  let unparsed = 0;

  const lines = splitLinesPreserveEmpty(input).map((line) => {
    if (line.trim() === "") {
      return line;
    }

    if (options.direction === "toAbsolute") {
      const parsed = parseRelativeExpression(line, now);
      if (!parsed) {
        unparsed += 1;
        return line;
      }
      converted += 1;
      return formatAbsoluteDate(parsed.date, options.format, parsed.granularity, now, locale);
    }

    if (options.direction === "toRelative") {
      const parsed = parseAbsoluteExpression(line, now);
      if (!parsed) {
        unparsed += 1;
        return line;
      }
      converted += 1;
      return formatRelativeDelta(parsed.date, parsed.dateOnly, options.style, now);
    }

    // Auto-detect: try relative first, then absolute
    const rel = parseRelativeExpression(line, now);
    if (rel) {
      converted += 1;
      return formatAbsoluteDate(rel.date, options.format, rel.granularity, now, locale);
    }
    const abs = parseAbsoluteExpression(line, now);
    if (abs) {
      converted += 1;
      return formatRelativeDelta(abs.date, abs.dateOnly, options.style, now);
    }
    unparsed += 1;
    return line;
  });

  const warning =
    unparsed > 0 ? `${unparsed} line${unparsed === 1 ? "" : "s"} could not be parsed and left unchanged` : undefined;
  return {
    output: joinLines(lines),
    message: `Converted ${converted} time value${converted === 1 ? "" : "s"}`,
    warning,
  };
}
