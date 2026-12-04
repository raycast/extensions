import { CronDayOfMonth, CronDayOfWeek, CronExpressionParser, CronHour, CronMinute, CronMonth } from "cron-parser";
import cronstrue from "cronstrue";

const timeZoneAliases = new Map([
  ["UTC", "UTC"],
  ["GMT", "UTC"],
  ["SGT", "Asia/Singapore"],
  ["ICT", "Asia/Ho_Chi_Minh"],
  ["JST", "Asia/Tokyo"],
  ["KST", "Asia/Seoul"],
  ["HKT", "Asia/Hong_Kong"],
]);

export function normalizeTimeZone(zone: string) {
  if (zone === "Asia/Saigon") return "Asia/Ho_Chi_Minh";
  if (zone === "Etc/UTC" || zone === "Etc/GMT") return "UTC";
  return zone;
}

function resolveTimeZone(suffix: string) {
  const alias = suffix.toUpperCase();
  const aliasZone = timeZoneAliases.get(alias);
  if (aliasZone) return { zone: aliasZone, suffix: alias };
  if (suffix.includes("/")) {
    try {
      const zone = normalizeTimeZone(Intl.DateTimeFormat("en", { timeZone: suffix }).resolvedOptions().timeZone);
      return { zone, suffix: zone };
    } catch {
      // Report unsupported zone names with the same guidance as ambiguous abbreviations.
    }
  }
  throw new Error(`Unknown time zone ${suffix}. Use UTC, SGT, or an IANA name like America/New_York.`);
}

export const presets = [
  ["Every minute", "* * * * *"],
  ["Every 5 minutes", "*/5 * * * *"],
  ["Every hour", "0 * * * *"],
  ["Every day at midnight", "0 0 * * *"],
  ["Every weekday at 09:00", "0 9 * * 1-5"],
  ["Every Sunday at midnight", "0 0 * * 0"],
] as const;

const fieldRules = [
  { name: "minute", label: "Minutes", bounds: CronMinute, atom: "\\d+" },
  { name: "hour", label: "Hours", bounds: CronHour, atom: "\\d+" },
  { name: "day of month", label: "Days of the month", bounds: CronDayOfMonth, atom: "\\d+" },
  { name: "month", label: "Months", bounds: CronMonth, atom: "(?:\\d+|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)" },
  { name: "weekday", label: "Weekdays", bounds: CronDayOfWeek, atom: "(?:\\d+|SUN|MON|TUE|WED|THU|FRI|SAT)" },
].map(({ name, label, bounds, atom }) => {
  const item = `(?:\\*|${atom}(?:-${atom})?)(?:/[1-9]\\d*)?`;
  return { name, label, bounds, pattern: new RegExp(`^${item}(?:,${item})*$`) };
});

function checkField(value: string, index: number) {
  const { name, label, bounds: { min, max }, pattern } = fieldRules[index];
  if (!pattern.test(value)) throw new Error(`Unsupported ${name} field: ${value}`);
  const outOfRange = value.replace(/\/\d+/g, "").match(/\d+/g)?.find((number) => (
    Number(number) < min || Number(number) > max
  ));
  if (outOfRange !== undefined) {
    throw new Error(`${label} must be ${min}–${max}. Got ${outOfRange}.`);
  }
}

export function validateCronField(value: string, index: number) {
  const field = value.toUpperCase();
  checkField(field, index);
  const sample = fieldRules.map((_, position) => position === index ? field : "*");
  CronExpressionParser.parse(sample.join(" "));
}

class MixedDayFieldsError extends Error {
  readonly dayOfMonthOnly: string;
  readonly weekdayOnly: string;

  constructor(fields: string[], suffix?: string) {
    super("Both day fields are restricted. Keep one day rule and set the other field to *.");
    const withWildcard = (index: number) => {
      const expression = fields.map((field, position) => position === index ? "*" : field).join(" ");
      return suffix ? `${expression} ${suffix}` : expression;
    };
    this.dayOfMonthOnly = withWildcard(4);
    this.weekdayOnly = withWildcard(2);
  }
}

export function previewSchedule(input: string, defaultZone: string, now: Date) {
  try {
    return { result: explain(input, defaultZone, now) };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : String(err),
      dayConflict: err instanceof MixedDayFieldsError ? err : undefined,
    };
  }
}

export function buildExpression(days: string, time: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("Use 24-hour time, for example 08:30.");
  }
  if (!/^(?:\*|1-5|[0-6])$/.test(days)) throw new Error("Select a day.");
  const [hour, minute] = time.split(":").map(Number);
  return [minute, hour, "*", "*", days].join(" ");
}

export function explain(raw: string, defaultZone: string, now = new Date()) {
  const tokens = raw.trim().split(/\s+/);
  const suffix = tokens[5];
  if (tokens.length !== 5 && (tokens.length !== 6 || !/^[A-Za-z]/.test(suffix))) {
    throw new Error("Use 5 fields: minute hour day-of-month month weekday. You can add a time zone after them.");
  }
  const fields = tokens.slice(0, 5).map((field) => field.toUpperCase());
  fields.forEach(checkField);
  const override = suffix ? resolveTimeZone(suffix) : undefined;
  if (fields[2] !== "*" && fields[4] !== "*") {
    throw new MixedDayFieldsError(fields, override?.suffix);
  }
  const zone = override?.zone ?? defaultZone;
  const expression = fields.join(" ");
  const schedule = CronExpressionParser.parse(expression, {
    tz: zone,
    currentDate: now,
  });
  const dates = Array.from({ length: 5 }, () => schedule.next().toDate());
  const { minute, hour, dayOfMonth, month, dayOfWeek } = schedule.fields;
  const parsedFields = [minute, hour, dayOfMonth, month, dayOfWeek];
  const descriptionFields = fields.map((field, index) => {
    if (index === 4) {
      // A weekday range can represent Sunday as both 0 and 7.
      const weekdays = dayOfWeek.values.filter((day) => day !== 7);
      if (weekdays.length === 7) return "*";
      return field.includes("/") || weekdays.length === 1 ? weekdays.join(",") : field;
    }
    const { values } = parsedFields[index];
    if (values.length === 1) return String(values[0]);
    if (index === 3 && field.includes(",") && field.includes("/")) {
      return values.join(",");
    }
    return field;
  });
  const description = cronstrue.toString(descriptionFields.join(" "), {
    use24HourTimeFormat: true,
    locale: "en",
  });
  const input = override ? `${expression} ${override.suffix}` : expression;
  return { expression, input, zone, timeZoneSuffix: override?.suffix, description, dates };
}
