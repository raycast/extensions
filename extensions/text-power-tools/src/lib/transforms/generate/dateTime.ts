import { normalizeLocale } from "../../text";
import { TransformSettings } from "../../types";

export type DateTimeFactKind =
  "date" | "localDate" | "time" | "localTime" | "timestamp" | "localTimestamp" | "utcTimestamp" | "unixTimestamp";

export interface InsertFactOptions {
  customFormat?: string;
  timezone?: string;
  now?: Date;
}

function validateTimeZone(raw: string | undefined): string | undefined {
  const tz = raw?.trim();
  if (!tz) {
    return undefined;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    throw new Error(`Invalid timezone: "${tz}". Use an IANA timezone name like "UTC" or "Asia/Tehran".`);
  }
}

function formatCustomDateTime(date: Date, pattern: string, timeZone: string | undefined): string {
  const partsFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const partMap: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(date)) {
    if (part.type !== "literal") {
      partMap[part.type] = part.value;
    }
  }
  const yearNum = Number(partMap.year);
  const monthNum = Number(partMap.month);
  const dayNum = Number(partMap.day);
  let hour24 = Number(partMap.hour);
  if (hour24 === 24) {
    hour24 = 0;
  }
  const minuteNum = Number(partMap.minute);
  const secondNum = Number(partMap.second);
  const msNum = date.getMilliseconds();

  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const isPm = hour24 >= 12;

  const monthLong = new Intl.DateTimeFormat("en-US", { timeZone, month: "long" }).format(date);
  const monthShort = new Intl.DateTimeFormat("en-US", { timeZone, month: "short" }).format(date);
  const weekdayLong = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long" }).format(date);
  const weekdayShort = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(date);

  const wallAsUtcMs = Date.UTC(yearNum, monthNum - 1, dayNum, hour24, minuteNum, secondNum);
  const epochSecMs = Math.floor(date.getTime() / 1000) * 1000;
  const offsetMinutes = Math.round((wallAsUtcMs - epochSecMs) / 60000);
  const offsetSign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offH = String(Math.floor(absOffset / 60)).padStart(2, "0");
  const offM = String(absOffset % 60).padStart(2, "0");

  const tokens: Record<string, string> = {
    YYYY: String(yearNum).padStart(4, "0"),
    YY: String(yearNum).padStart(4, "0").slice(-2),
    MMMM: monthLong,
    MMM: monthShort,
    MM: String(monthNum).padStart(2, "0"),
    M: String(monthNum),
    dddd: weekdayLong,
    ddd: weekdayShort,
    DD: String(dayNum).padStart(2, "0"),
    D: String(dayNum),
    HH: String(hour24).padStart(2, "0"),
    H: String(hour24),
    hh: String(hour12).padStart(2, "0"),
    h: String(hour12),
    mm: String(minuteNum).padStart(2, "0"),
    m: String(minuteNum),
    ss: String(secondNum).padStart(2, "0"),
    s: String(secondNum),
    SSS: String(msNum).padStart(3, "0"),
    A: isPm ? "PM" : "AM",
    a: isPm ? "pm" : "am",
    ZZ: `${offsetSign}${offH}${offM}`,
    Z: `${offsetSign}${offH}:${offM}`,
    X: Math.floor(date.getTime() / 1000).toString(),
    x: date.getTime().toString(),
  };

  return pattern.replace(
    /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D|HH|H|hh|h|mm|m|ss|s|SSS|A|a|ZZ|Z|X|x/g,
    (match, escaped?: string) => (escaped !== undefined ? escaped : (tokens[match] ?? match)),
  );
}

export function insertFact(
  what: DateTimeFactKind,
  settings: TransformSettings,
  options: InsertFactOptions = {},
): string {
  const locale = normalizeLocale(settings.customLocale);
  const now = options.now ?? new Date();
  const timeZone = validateTimeZone(options.timezone);
  const customFormat = options.customFormat?.trim() ?? "";

  if (customFormat !== "") {
    return formatCustomDateTime(now, customFormat, timeZone);
  }

  const tzOptions: Intl.DateTimeFormatOptions | undefined = timeZone ? { timeZone } : undefined;
  switch (what) {
    case "date":
      return now.toLocaleDateString("en-US", tzOptions);
    case "localDate":
      return now.toLocaleDateString(locale, tzOptions);
    case "time":
      return now.toLocaleTimeString("en-US", tzOptions);
    case "localTime":
      return now.toLocaleTimeString(locale, tzOptions);
    case "timestamp":
      return now.toLocaleString("en-US", tzOptions);
    case "localTimestamp":
      return now.toLocaleString(locale, tzOptions);
    case "utcTimestamp":
      return now.toISOString();
    case "unixTimestamp":
      return Math.floor(now.getTime() / 1000).toString();
  }
}
