import { ExecutionResult, joinLines, splitLinesPreserveEmpty } from "../types";

export type HumanizeMode =
  | "auto"
  | "bytesBinary"
  | "bytesDecimal"
  | "bytesCompare"
  | "convertBytes"
  | "duration"
  | "durationShort"
  | "numberShort"
  | "numberLong"
  | "ordinal"
  | "numberWords"
  | "list"
  | "cron"
  | "cronNextRuns";

export type ByteUnit =
  "bits" | "bytes" | "KB" | "MB" | "GB" | "TB" | "PB" | "EB" | "KiB" | "MiB" | "GiB" | "TiB" | "PiB" | "EiB";

export interface HumanizeExtraOptions {
  fromByteUnit?: "auto" | ByteUnit;
  toByteUnit?: ByteUnit;
  referenceDate?: string;
  timezone?: string;
  runCount?: number;
}

export type FixedByteUnit = "auto" | "B" | "KiB" | "MiB" | "GiB" | "KB" | "MB" | "GB";

const FIXED_UNIT_FACTORS: Record<Exclude<FixedByteUnit, "auto">, number> = {
  B: 1,
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
  KB: 1_000,
  MB: 1_000 ** 2,
  GB: 1_000 ** 3,
};

const BINARY_UNITS = ["B", "KiB", "MiB", "GiB", "TiB", "PiB", "EiB"] as const;
const DECIMAL_UNITS = ["B", "KB", "MB", "GB", "TB", "PB", "EB"] as const;

const BYTE_UNIT_FACTORS: Record<string, number> = {
  bit: 1 / 8,
  bits: 1 / 8,
  b: 1,
  byte: 1,
  bytes: 1,
  kb: 1_000,
  mb: 1_000 ** 2,
  gb: 1_000 ** 3,
  tb: 1_000 ** 4,
  pb: 1_000 ** 5,
  eb: 1_000 ** 6,
  kib: 1024,
  mib: 1024 ** 2,
  gib: 1024 ** 3,
  tib: 1024 ** 4,
  pib: 1024 ** 5,
  eib: 1024 ** 6,
};

const EXACT_BYTE_UNIT_FACTORS: Record<ByteUnit, number> = {
  bits: 1 / 8,
  bytes: 1,
  KB: 1_000,
  MB: 1_000 ** 2,
  GB: 1_000 ** 3,
  TB: 1_000 ** 4,
  PB: 1_000 ** 5,
  EB: 1_000 ** 6,
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
  TiB: 1024 ** 4,
  PiB: 1024 ** 5,
  EiB: 1024 ** 6,
};

const TIME_UNIT_MS: Record<string, number> = {
  ms: 1,
  msec: 1,
  msecs: 1,
  millisecond: 1,
  milliseconds: 1,
  s: 1_000,
  sec: 1_000,
  secs: 1_000,
  second: 1_000,
  seconds: 1_000,
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  minute: 60_000,
  minutes: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hrs: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
  w: 7 * 86_400_000,
  wk: 7 * 86_400_000,
  wks: 7 * 86_400_000,
  week: 7 * 86_400_000,
  weeks: 7 * 86_400_000,
  y: 365 * 86_400_000,
  yr: 365 * 86_400_000,
  yrs: 365 * 86_400_000,
  year: 365 * 86_400_000,
  years: 365 * 86_400_000,
};

const BYTE_INPUT_REGEX =
  /^\s*([+-]?[\d,]+(?:\.\d+)?)\s*(bits?|bytes?|kib|mib|gib|tib|pib|eib|kb|mb|gb|tb|pb|eb|b)?\s*$/i;
const BYTE_WITH_UNIT_REGEX = /^\s*[+-]?[\d,]+(?:\.\d+)?\s*(bytes?|kib|mib|gib|tib|pib|eib|kb|mb|gb|tb|pb|eb|b)\s*$/i;
const DURATION_PART_REGEX =
  /([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|years?|yrs?|y)/gi;
const PLAIN_NUMBER_REGEX = /^\s*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*$/;
const PLAIN_INTEGER_REGEX = /^\s*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+))\s*$/;

const DURATION_DECOMP: ReadonlyArray<{ ms: number; long: string; longPlural: string; short: string }> = [
  { ms: 365 * 86_400_000, long: "year", longPlural: "years", short: "y" },
  { ms: 86_400_000, long: "day", longPlural: "days", short: "d" },
  { ms: 3_600_000, long: "hour", longPlural: "hours", short: "h" },
  { ms: 60_000, long: "minute", longPlural: "minutes", short: "m" },
  { ms: 1_000, long: "second", longPlural: "seconds", short: "s" },
  { ms: 1, long: "millisecond", longPlural: "milliseconds", short: "ms" },
];

const SHORT_NUMBER_SCALES: ReadonlyArray<{ value: number; short: string; long: string }> = [
  { value: 1e15, short: "Q", long: "quadrillion" },
  { value: 1e12, short: "T", long: "trillion" },
  { value: 1e9, short: "B", long: "billion" },
  { value: 1e6, short: "M", long: "million" },
  { value: 1e3, short: "K", long: "thousand" },
];

const ONES = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const WORD_SCALES = ["", "thousand", "million", "billion", "trillion", "quadrillion"];

function clampDecimals(decimals: number): number {
  if (!Number.isFinite(decimals)) {
    return 2;
  }
  return Math.max(0, Math.min(10, Math.trunc(decimals)));
}

function formatNumber(value: number, decimals: number): string {
  const d = clampDecimals(decimals);
  if (Object.is(value, -0)) {
    return "0";
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  const fixed = value.toFixed(d);
  return fixed.replace(/\.?0+$/, "");
}

function parseCleanNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function parseBytes(line: string, defaultUnit: ByteUnit = "bytes"): number | null {
  const match = BYTE_INPUT_REGEX.exec(line);
  if (!match) {
    return null;
  }
  const num = parseCleanNumber(match[1]);
  if (num === null) {
    return null;
  }
  if (match[2]) {
    const unit = match[2].toLowerCase();
    const factor = BYTE_UNIT_FACTORS[unit];
    return factor ? num * factor : null;
  }
  return num * EXACT_BYTE_UNIT_FACTORS[defaultUnit];
}

export function convertByteUnits(
  rawLine: string,
  fromUnit: "auto" | ByteUnit,
  toUnit: ByteUnit,
  decimals = 2,
): string | null {
  const bytes = parseBytes(rawLine, fromUnit === "auto" ? "bytes" : fromUnit);
  if (bytes === null) {
    return null;
  }
  let scaled = bytes / EXACT_BYTE_UNIT_FACTORS[toUnit];
  if (Math.abs(scaled - Math.round(scaled)) < 1e-12) {
    scaled = Math.round(scaled);
  }
  return `${formatNumber(scaled, decimals)} ${toUnit}`;
}

export function formatBytes(bytes: number, binary: boolean, decimals = 2, fixedUnit: FixedByteUnit = "auto"): string {
  if (!Number.isFinite(bytes)) {
    throw new Error("Byte value must be a valid finite number.");
  }
  const sign = bytes < 0 ? "-" : "";
  const abs = Math.abs(bytes);
  if (fixedUnit !== "auto") {
    const factor = FIXED_UNIT_FACTORS[fixedUnit];
    return `${sign}${formatNumber(abs / factor, decimals)} ${fixedUnit}`;
  }
  const base = binary ? 1024 : 1000;
  const units = binary ? BINARY_UNITS : DECIMAL_UNITS;
  if (abs === 0) {
    return "0 B";
  }
  if (abs < base) {
    return `${sign}${formatNumber(abs, decimals)} B`;
  }
  const exp = Math.min(units.length - 1, Math.floor(Math.log(abs) / Math.log(base)));
  const scaled = abs / base ** exp;
  return `${sign}${formatNumber(scaled, decimals)} ${units[exp]}`;
}

function parseDurationMs(line: string): number | null {
  const trimmed = line.trim();
  if (!trimmed) {
    return null;
  }
  const plainMatch = PLAIN_NUMBER_REGEX.exec(trimmed);
  if (plainMatch) {
    return parseCleanNumber(plainMatch[1]);
  }

  let total = 0;
  let matchedCount = 0;
  let remaining = "";
  let lastIndex = 0;
  const regex = new RegExp(DURATION_PART_REGEX.source, DURATION_PART_REGEX.flags);

  for (const match of trimmed.matchAll(regex)) {
    const start = match.index ?? 0;
    remaining += trimmed.slice(lastIndex, start);
    lastIndex = start + match[0].length;
    const value = parseCleanNumber(match[1]);
    const unit = match[2].toLowerCase();
    const factor = TIME_UNIT_MS[unit];
    if (value === null || factor === undefined) {
      return null;
    }
    total += value * factor;
    matchedCount += 1;
  }
  remaining += trimmed.slice(lastIndex);

  if (matchedCount === 0) {
    return null;
  }
  // Allow only whitespace, commas, or "and" between compound duration parts
  if (remaining.replace(/[\s,]+|\band\b/gi, "").length > 0) {
    return null;
  }
  return total;
}

export function formatDuration(ms: number, compact = false): string {
  if (!Number.isFinite(ms)) {
    throw new Error("Duration value must be a valid finite number.");
  }
  const rounded = Math.round(ms);
  if (rounded === 0) {
    return compact ? "0ms" : "0 milliseconds";
  }
  const sign = rounded < 0 ? "-" : "";
  let remaining = Math.abs(rounded);
  const parts: string[] = [];

  for (const unit of DURATION_DECOMP) {
    if (remaining >= unit.ms) {
      const count = Math.floor(remaining / unit.ms);
      remaining -= count * unit.ms;
      if (compact) {
        parts.push(`${count}${unit.short}`);
      } else {
        parts.push(`${count} ${count === 1 ? unit.long : unit.longPlural}`);
      }
    }
  }

  return `${sign}${parts.join(" ")}`;
}

function formatScaledNumber(value: number, long: boolean, decimals: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  for (const scale of SHORT_NUMBER_SCALES) {
    if (abs >= scale.value) {
      const scaled = abs / scale.value;
      const numStr = formatNumber(scaled, decimals);
      return long ? `${sign}${numStr} ${scale.long}` : `${sign}${numStr}${scale.short}`;
    }
  }
  return `${sign}${formatNumber(abs, decimals)}`;
}

function ordinalSuffix(n: bigint): string {
  const abs = n < 0n ? -n : n;
  const mod100 = abs % 100n;
  if (mod100 >= 11n && mod100 <= 13n) {
    return "th";
  }
  switch (abs % 10n) {
    case 1n:
      return "st";
    case 2n:
      return "nd";
    case 3n:
      return "rd";
    default:
      return "th";
  }
}

export function formatOrdinal(line: string): string | null {
  const trimmed = line.trim();
  const intMatch = PLAIN_INTEGER_REGEX.exec(trimmed);
  if (intMatch) {
    const n = BigInt(intMatch[1].replace(/,/g, ""));
    return `${intMatch[1]}${ordinalSuffix(n)}`;
  }
  // Support inline integers in prose
  if (!/(?<!\d)-?\d+(?!\d)/.test(trimmed)) {
    return null;
  }
  return line.replace(/(?<![\d.a-zA-Z])(-?\d+)(?![\d.a-zA-Z])/g, (full, digits: string) => {
    const n = BigInt(digits);
    return `${full}${ordinalSuffix(n)}`;
  });
}

function chunkToWords(num: number): string {
  const parts: string[] = [];
  if (num >= 100) {
    parts.push(`${ONES[Math.floor(num / 100)]} hundred`);
    num %= 100;
  }
  if (num >= 20) {
    const ten = Math.floor(num / 10);
    const one = num % 10;
    parts.push(one > 0 ? `${TENS[ten]}-${ONES[one]}` : TENS[ten]);
  } else if (num > 0) {
    parts.push(ONES[num]);
  }
  return parts.join(" ");
}

export function numberToWords(raw: string): string | null {
  const intMatch = PLAIN_INTEGER_REGEX.exec(raw);
  if (!intMatch) {
    return null;
  }
  let n = BigInt(intMatch[1].replace(/,/g, ""));
  if (n === 0n) {
    return "zero";
  }
  const negative = n < 0n;
  if (negative) {
    n = -n;
  }
  if (n >= 10n ** 18n) {
    return null;
  }

  const parts: string[] = [];
  let scaleIndex = 0;
  while (n > 0n) {
    const chunk = Number(n % 1000n);
    if (chunk > 0) {
      const words = chunkToWords(chunk);
      const scale = WORD_SCALES[scaleIndex];
      parts.unshift(scale ? `${words} ${scale}` : words);
    }
    n /= 1000n;
    scaleIndex += 1;
  }
  const body = parts.join(" ");
  return negative ? `minus ${body}` : body;
}

const CRON_MACROS: Record<string, string> = {
  "@yearly": "Every year at 00:00 on January 1",
  "@annually": "Every year at 00:00 on January 1",
  "@monthly": "Every month at 00:00 on day 1",
  "@weekly": "Every week at 00:00 on Sunday",
  "@daily": "Every day at 00:00",
  "@midnight": "Every day at 00:00",
  "@hourly": "Every hour at minute 0",
};

const CRON_MONTH_NAMES = [
  "",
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

const CRON_MONTH_ALIASES: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
};

const CRON_DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const CRON_DOW_ALIASES: Record<string, number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

interface CronSegment {
  kind: "any" | "value" | "range";
  start: number;
  end: number;
  step?: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseCronAtom(raw: string, min: number, max: number, aliases?: Record<string, number>): number | null {
  const upper = raw.toUpperCase();
  if (aliases && Object.prototype.hasOwnProperty.call(aliases, upper)) {
    return aliases[upper];
  }
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    return null;
  }
  return value;
}

function parseCronField(
  field: string,
  min: number,
  max: number,
  aliases?: Record<string, number>,
): CronSegment[] | null {
  if (!field) {
    return null;
  }
  const parts = field.split(",");
  const segments: CronSegment[] = [];

  for (const part of parts) {
    if (!part) {
      return null;
    }
    const slashParts = part.split("/");
    if (slashParts.length > 2) {
      return null;
    }
    const base = slashParts[0];
    let step: number | undefined;
    if (slashParts.length === 2) {
      if (!/^\d+$/.test(slashParts[1])) {
        return null;
      }
      step = Number(slashParts[1]);
      if (!Number.isInteger(step) || step < 1) {
        return null;
      }
    }

    if (base === "*") {
      segments.push({ kind: "any", start: min, end: max, step });
      continue;
    }

    const dashParts = base.split("-");
    if (dashParts.length > 2) {
      return null;
    }
    if (dashParts.length === 2) {
      const start = parseCronAtom(dashParts[0], min, max, aliases);
      const end = parseCronAtom(dashParts[1], min, max, aliases);
      if (start === null || end === null || start > end) {
        return null;
      }
      segments.push({ kind: "range", start, end, step });
      continue;
    }

    const value = parseCronAtom(base, min, max, aliases);
    if (value === null) {
      return null;
    }
    segments.push({ kind: "value", start: value, end: value, step });
  }

  return segments;
}

function formatNaturalList(items: string[]): string {
  if (items.length <= 1) {
    return items[0] ?? "";
  }
  if (items.length === 2) {
    return `${items[0]} and ${items[1]}`;
  }
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function describeCronSegments(segments: CronSegment[], formatValue: (n: number) => string, unitPlural: string): string {
  const parts = segments.map((seg) => {
    if (seg.kind === "any") {
      if (seg.step && seg.step > 1) {
        return `every ${seg.step} ${unitPlural}`;
      }
      return `every`;
    }
    if (seg.kind === "range") {
      const rangeText = `${formatValue(seg.start)} through ${formatValue(seg.end)}`;
      return seg.step && seg.step > 1 ? `every ${seg.step} ${unitPlural} from ${rangeText}` : rangeText;
    }
    if (seg.step && seg.step > 1) {
      return `every ${seg.step} ${unitPlural} starting at ${formatValue(seg.start)}`;
    }
    return formatValue(seg.start);
  });
  return formatNaturalList(parts);
}

function isSimpleAny(segments: CronSegment[]): boolean {
  return segments.length === 1 && segments[0].kind === "any" && !segments[0].step;
}

function isStepAny(segments: CronSegment[]): number | null {
  if (segments.length === 1 && segments[0].kind === "any" && segments[0].step) {
    return segments[0].step;
  }
  return null;
}

function isSingleValue(segments: CronSegment[]): number | null {
  if (segments.length === 1 && segments[0].kind === "value" && !segments[0].step) {
    return segments[0].start;
  }
  return null;
}

function isSimpleRange(segments: CronSegment[]): { start: number; end: number } | null {
  if (segments.length === 1 && segments[0].kind === "range" && !segments[0].step) {
    return { start: segments[0].start, end: segments[0].end };
  }
  return null;
}

export function humanizeCron(expr: string): string | null {
  const trimmed = expr.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("@")) {
    return CRON_MACROS[trimmed.toLowerCase()] ?? null;
  }

  const fields = trimmed.split(/\s+/);
  if (fields.length !== 5) {
    return null;
  }

  const minSegs = parseCronField(fields[0], 0, 59);
  const hourSegs = parseCronField(fields[1], 0, 23);
  const domSegs = parseCronField(fields[2], 1, 31);
  const monthSegs = parseCronField(fields[3], 1, 12, CRON_MONTH_ALIASES);
  const dowSegs = parseCronField(fields[4], 0, 7, CRON_DOW_ALIASES);

  if (!minSegs || !hourSegs || !domSegs || !monthSegs || !dowSegs) {
    return null;
  }

  const minAny = isSimpleAny(minSegs);
  const hourAny = isSimpleAny(hourSegs);
  const domAny = isSimpleAny(domSegs);
  const monthAny = isSimpleAny(monthSegs);
  const dowAny = isSimpleAny(dowSegs);

  const minStep = isStepAny(minSegs);
  const hourStep = isStepAny(hourSegs);
  const minSingle = isSingleValue(minSegs);
  const hourSingle = isSingleValue(hourSegs);
  const hourRange = isSimpleRange(hourSegs);

  let timeText: string;
  if (minSingle !== null && hourSingle !== null) {
    timeText = `At ${pad2(hourSingle)}:${pad2(minSingle)}`;
  } else if (minAny && hourAny) {
    timeText = "Every minute";
  } else if (minStep !== null && hourAny) {
    timeText = minStep === 1 ? "Every minute" : `Every ${minStep} minutes`;
  } else if (minSingle !== null && hourAny) {
    timeText = minSingle === 0 ? "Every hour" : `Every hour at minute ${minSingle}`;
  } else if (minStep !== null && hourRange !== null) {
    const prefix = minStep === 1 ? "Every minute" : `Every ${minStep} minutes`;
    timeText = `${prefix}, between ${pad2(hourRange.start)}:00 and ${pad2(hourRange.end)}:59`;
  } else if (minSingle !== null && hourRange !== null) {
    timeText = `At minute ${minSingle}, between ${pad2(hourRange.start)}:00 and ${pad2(hourRange.end)}:59`;
  } else if (minSingle !== null && hourStep !== null) {
    timeText = `At minute ${minSingle}, ${hourStep === 1 ? "every hour" : `every ${hourStep} hours`}`;
  } else if (minAny && hourSingle !== null) {
    timeText = `Every minute during hour ${pad2(hourSingle)}`;
  } else if (minAny && hourRange !== null) {
    timeText = `Every minute, between ${pad2(hourRange.start)}:00 and ${pad2(hourRange.end)}:59`;
  } else {
    const minDesc = minAny
      ? "Every minute"
      : minStep !== null
        ? minStep === 1
          ? "Every minute"
          : `Every ${minStep} minutes`
        : minSegs.length === 1 && minSegs[0].step && minSegs[0].step > 1
          ? (() => {
              const s = describeCronSegments(minSegs, String, "minutes");
              return s.charAt(0).toUpperCase() + s.slice(1);
            })()
          : `At minute ${describeCronSegments(minSegs, String, "minutes")}`;
    const hourDesc = hourAny
      ? ""
      : hourStep !== null
        ? hourStep === 1
          ? "every hour"
          : `every ${hourStep} hours`
        : hourSingle !== null
          ? `past hour ${pad2(hourSingle)}`
          : `during hours ${describeCronSegments(hourSegs, pad2, "hours")}`;
    timeText = hourDesc ? `${minDesc}, ${hourDesc}` : minDesc;
  }

  const qualifiers: string[] = [];
  if (!domAny) {
    qualifiers.push(`on day ${describeCronSegments(domSegs, String, "days")} of the month`);
  }
  if (!monthAny) {
    qualifiers.push(`in ${describeCronSegments(monthSegs, (n) => CRON_MONTH_NAMES[n] ?? String(n), "months")}`);
  }
  if (!dowAny) {
    const dowDesc = describeCronSegments(dowSegs, (n) => CRON_DOW_NAMES[n] ?? String(n), "days");
    const isEvery = dowSegs.length === 1 && dowSegs[0].kind === "any";
    qualifiers.push(isEvery ? dowDesc : `${domAny ? "on " : "and on "}${dowDesc}`);
  }

  if (qualifiers.length === 0) {
    if (minSingle !== null && hourSingle !== null) {
      return `${timeText} every day`;
    }
    return timeText;
  }

  return `${timeText}, ${qualifiers.join(" ")}`;
}

export function humanizeList(input: string): string {
  const lines = splitLinesPreserveEmpty(input)
    .map((l) => l.trim())
    .filter(Boolean);
  const items =
    lines.length === 1 && lines[0].includes(",")
      ? lines[0]
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : lines;

  if (items.length === 0) {
    return "";
  }
  if (items.length === 1) {
    return items[0];
  }
  if (items.length === 2) {
    return `${items[0]} and ${items[1]}`;
  }
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

const CRON_MACRO_EXPRESSIONS: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

const WEEKDAY_SHORT_TO_NUM: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function expandCronSegments(segments: CronSegment[], min: number, max: number, normalizeDow = false): Set<number> {
  const out = new Set<number>();
  for (const seg of segments) {
    const step = seg.step ?? 1;
    const end = seg.kind === "value" && seg.step ? max : seg.end;
    for (let v = seg.start; v <= end; v += step) {
      if (v >= min && v <= max) {
        out.add(normalizeDow && v === 7 ? 0 : v);
      }
    }
  }
  return out;
}

function getZonedDateParts(
  formatter: Intl.DateTimeFormat,
  timestampMs: number,
): { year: number; month: number; day: number; hour: number; minute: number; dow: number } {
  const parts = formatter.formatToParts(new Date(timestampMs));
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let dow = 0;
  for (const part of parts) {
    switch (part.type) {
      case "year":
        year = Number(part.value);
        break;
      case "month":
        month = Number(part.value);
        break;
      case "day":
        day = Number(part.value);
        break;
      case "hour":
        hour = Number(part.value) % 24;
        break;
      case "minute":
        minute = Number(part.value);
        break;
      case "weekday":
        dow = WEEKDAY_SHORT_TO_NUM[part.value] ?? 0;
        break;
    }
  }
  return { year, month, day, hour, minute, dow };
}

export function getNextCronRuns(
  expr: string,
  options: { referenceDate?: string; timezone?: string; runCount?: number } = {},
): string[] {
  const trimmed = expr.trim();
  const resolvedExpr = trimmed.startsWith("@") ? CRON_MACRO_EXPRESSIONS[trimmed.toLowerCase()] : trimmed;
  if (!resolvedExpr) {
    throw new Error(`Invalid cron expression: "${trimmed}".`);
  }
  const fields = resolvedExpr.split(/\s+/);
  if (fields.length !== 5) {
    throw new Error(`Invalid cron expression: "${trimmed}" (expected 5 fields).`);
  }
  const minSegs = parseCronField(fields[0], 0, 59);
  const hourSegs = parseCronField(fields[1], 0, 23);
  const domSegs = parseCronField(fields[2], 1, 31);
  const monthSegs = parseCronField(fields[3], 1, 12, CRON_MONTH_ALIASES);
  const dowSegs = parseCronField(fields[4], 0, 7, CRON_DOW_ALIASES);
  if (!minSegs || !hourSegs || !domSegs || !monthSegs || !dowSegs) {
    throw new Error(`Invalid cron expression: "${trimmed}".`);
  }

  const runCount = options.runCount ?? 5;
  if (!Number.isInteger(runCount) || runCount < 1 || runCount > 100) {
    throw new Error("Run Count must be an integer between 1 and 100.");
  }

  let startMs: number;
  if (options.referenceDate && options.referenceDate.trim() !== "") {
    const parsed = Date.parse(options.referenceDate.trim());
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid reference date: "${options.referenceDate}".`);
    }
    startMs = parsed;
  } else {
    startMs = Date.now();
  }

  const timeZone = options.timezone && options.timezone.trim() !== "" ? options.timezone.trim() : "UTC";
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
  } catch {
    throw new Error(`Invalid timezone: "${timeZone}".`);
  }

  const mins = expandCronSegments(minSegs, 0, 59);
  const hours = expandCronSegments(hourSegs, 0, 23);
  const doms = expandCronSegments(domSegs, 1, 31);
  const months = expandCronSegments(monthSegs, 1, 12);
  const dows = expandCronSegments(dowSegs, 0, 7, true);
  const domRestricted = !isSimpleAny(domSegs);
  const dowRestricted = !isSimpleAny(dowSegs);

  const runs: string[] = [];
  let cursorMs = Math.floor(startMs / 60_000) * 60_000 + 60_000;
  const maxCursorMs = cursorMs + 10 * 366 * 24 * 60 * 60_000;

  while (runs.length < runCount && cursorMs <= maxCursorMs) {
    const p = getZonedDateParts(formatter, cursorMs);
    if (!months.has(p.month)) {
      // Leave a 1-hour DST safety buffer so midnight (00:00) on spring-forward days is never skipped.
      cursorMs += Math.max(1, 23 - p.hour) * 3_600_000 - p.minute * 60_000;
      continue;
    }
    const dayMatches =
      domRestricted && dowRestricted ? doms.has(p.day) || dows.has(p.dow) : doms.has(p.day) && dows.has(p.dow);
    if (!dayMatches) {
      cursorMs += Math.max(1, 23 - p.hour) * 3_600_000 - p.minute * 60_000;
      continue;
    }
    if (!hours.has(p.hour)) {
      cursorMs += Math.max(1, 60 - p.minute) * 60_000;
      continue;
    }
    if (!mins.has(p.minute)) {
      cursorMs += 60_000;
      continue;
    }

    runs.push(`${p.year}-${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)} (${timeZone})`);
    cursorMs += 60_000;
  }

  return runs;
}

export function humanizeText(
  input: string,
  mode: HumanizeMode,
  decimals = 2,
  fixedByteUnit: FixedByteUnit = "auto",
  extraOptions: HumanizeExtraOptions = {},
): ExecutionResult {
  if (input === "") {
    return { output: "", message: "Empty input" };
  }

  if (mode === "list") {
    const output = humanizeList(input);
    return { output, message: "Humanized list" };
  }

  if (mode === "cronNextRuns") {
    const expressions = splitLinesPreserveEmpty(input).filter((line) => line.trim() !== "");
    if (expressions.length === 0) {
      return { output: "", message: "Empty input" };
    }
    const timeZone =
      extraOptions.timezone && extraOptions.timezone.trim() !== "" ? extraOptions.timezone.trim() : "UTC";
    const blocks = expressions.map((expr) => {
      const runs = getNextCronRuns(expr, {
        referenceDate: extraOptions.referenceDate,
        timezone: timeZone,
        runCount: extraOptions.runCount ?? 5,
      });
      return expressions.length === 1 ? runs.join("\n") : `${expr.trim()}\n${runs.join("\n")}`;
    });
    const count = extraOptions.runCount ?? 5;
    return {
      output: blocks.join("\n\n"),
      message: `Computed next ${count} run${count === 1 ? "" : "s"} in ${timeZone} (preview only; no cron job created)`,
    };
  }

  let unparsed = 0;
  let converted = 0;
  const d = clampDecimals(decimals);

  const lines = splitLinesPreserveEmpty(input).map((line) => {
    if (line.trim() === "") {
      return line;
    }

    let result: string | null = null;
    switch (mode) {
      case "bytesBinary": {
        const bytes = parseBytes(line);
        result = bytes === null ? null : formatBytes(bytes, true, d, fixedByteUnit);
        break;
      }
      case "bytesDecimal": {
        const bytes = parseBytes(line);
        result = bytes === null ? null : formatBytes(bytes, false, d, fixedByteUnit);
        break;
      }
      case "bytesCompare": {
        const bytes = parseBytes(line);
        if (bytes === null) {
          result = null;
        } else {
          const isBinFixed = fixedByteUnit === "KiB" || fixedByteUnit === "MiB" || fixedByteUnit === "GiB";
          const isDecFixed = fixedByteUnit === "KB" || fixedByteUnit === "MB" || fixedByteUnit === "GB";
          const binUnit: FixedByteUnit = isBinFixed || fixedByteUnit === "B" ? fixedByteUnit : "auto";
          const decUnit: FixedByteUnit = isDecFixed || fixedByteUnit === "B" ? fixedByteUnit : "auto";
          const bin = formatBytes(bytes, true, d, binUnit);
          const dec = formatBytes(bytes, false, Math.max(d, 3), decUnit).replace(/\bKB$/, "kB");
          result = `${bin} (binary) / ${dec} (decimal)`;
        }
        break;
      }
      case "convertBytes": {
        result = convertByteUnits(line, extraOptions.fromByteUnit ?? "auto", extraOptions.toByteUnit ?? "MiB", d);
        break;
      }
      case "duration": {
        const ms = parseDurationMs(line);
        result = ms === null ? null : formatDuration(ms, false);
        break;
      }
      case "durationShort": {
        const ms = parseDurationMs(line);
        result = ms === null ? null : formatDuration(ms, true);
        break;
      }
      case "numberShort": {
        const match = PLAIN_NUMBER_REGEX.exec(line);
        const num = match ? parseCleanNumber(match[1]) : null;
        result = num === null ? null : formatScaledNumber(num, false, d);
        break;
      }
      case "numberLong": {
        const match = PLAIN_NUMBER_REGEX.exec(line);
        const num = match ? parseCleanNumber(match[1]) : null;
        result = num === null ? null : formatScaledNumber(num, true, d);
        break;
      }
      case "ordinal": {
        result = formatOrdinal(line);
        break;
      }
      case "numberWords": {
        result = numberToWords(line);
        break;
      }
      case "cron": {
        result = humanizeCron(line);
        break;
      }
      case "auto": {
        const cron = humanizeCron(line);
        if (cron !== null) {
          result = cron;
        } else if (BYTE_WITH_UNIT_REGEX.test(line)) {
          const bytes = parseBytes(line);
          result = bytes === null ? null : formatBytes(bytes, true, d, fixedByteUnit);
        } else {
          const plainMatch = PLAIN_NUMBER_REGEX.exec(line);
          if (plainMatch) {
            const num = parseCleanNumber(plainMatch[1]);
            if (num !== null) {
              if (Math.abs(num) >= 1000) {
                result = formatScaledNumber(num, false, d);
              } else if (PLAIN_INTEGER_REGEX.test(line)) {
                result = numberToWords(line);
              } else {
                result = formatNumber(num, d);
              }
            }
          } else {
            const ms = parseDurationMs(line);
            if (ms !== null) {
              result = formatDuration(ms, false);
            }
          }
        }
        break;
      }
    }

    if (result === null) {
      unparsed += 1;
      return line;
    }
    converted += 1;
    return result;
  });

  const warning =
    unparsed > 0 ? `${unparsed} line${unparsed === 1 ? "" : "s"} could not be parsed and left unchanged` : undefined;
  return {
    output: joinLines(lines),
    message: `Humanized ${converted} line${converted === 1 ? "" : "s"}`,
    warning,
  };
}
