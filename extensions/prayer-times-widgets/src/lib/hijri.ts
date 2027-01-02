import type { HijriDayStart } from "./types";

export interface HijriDateParts {
  day: number;
  month: number;
  year: number;
}

export type MoonPhaseId =
  | "new"
  | "waxing-crescent"
  | "first-quarter"
  | "waxing-gibbous"
  | "full"
  | "waning-gibbous"
  | "last-quarter"
  | "waning-crescent";

export interface MoonPhaseInfo {
  id: MoonPhaseId;
  fraction: number;
  name: string;
}

export interface HijriMilestoneCountdown {
  target: "ramadan" | "eid-al-fitr";
  daysRemaining: number;
  fraction: number;
  daysLabel: string;
  untilLabel: string;
}

export interface HijriDisplayInfo {
  hijriTitle: string;
  hijriTitleWithEra: string;
  hijriShortTitle: string;
  gregorianSubtitle: string;
  gregorianCompactDate: string;
  parts: HijriDateParts;
  monthLength: number;
  moonPhase: MoonPhaseInfo;
  milestone: HijriMilestoneCountdown;
  usedMaghribRollover: boolean;
  nextRolloverAt: Date;
}

export interface HijriFormatSettings {
  hijriAdjustment: number;
  hijriDayStart: HijriDayStart;
}

const MOON_PHASE_NAMES: Record<MoonPhaseId, string> = {
  new: "New Moon",
  "waxing-crescent": "Waxing Crescent",
  "first-quarter": "First Quarter",
  "waxing-gibbous": "Waxing Gibbous",
  full: "Full Moon",
  "waning-gibbous": "Waning Gibbous",
  "last-quarter": "Last Quarter",
  "waning-crescent": "Waning Crescent",
};

const HIJRI_NUMERIC_FORMATTER = new Intl.DateTimeFormat("en-US-u-ca-islamic-umalqura-nu-latn", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
});

const HIJRI_LONG_FORMATTER = new Intl.DateTimeFormat("en-US-u-ca-islamic-umalqura-nu-latn", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const GREGORIAN_LONG_FORMATTER = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
});

const GREGORIAN_COMPACT_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

/**
 * Creates a local noon Date shifted by `deltaDays`, avoiding DST midnight edge cases.
 */
export function addCalendarDays(date: Date, deltaDays: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + deltaDays, 12, 0, 0, 0);
}

/**
 * Returns the next local midnight after `now`.
 */
export function getNextLocalMidnight(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
}

function extractNumericParts(effectiveDate: Date): HijriDateParts {
  const parts = HIJRI_NUMERIC_FORMATTER.formatToParts(effectiveDate);
  const day = Number.parseInt(parts.find((p) => p.type === "day")?.value ?? "1", 10);
  const month = Number.parseInt(parts.find((p) => p.type === "month")?.value ?? "1", 10);
  const year = Number.parseInt(parts.find((p) => p.type === "year")?.value ?? "1448", 10);
  return { day, month, year };
}

export function getHijriDateParts(date: Date, adjustmentDays = 0): HijriDateParts {
  return extractNumericParts(addCalendarDays(date, adjustmentDays));
}

export function isRamadanDate(date: Date, adjustmentDays = 0): boolean {
  return getHijriDateParts(date, adjustmentDays).month === 9;
}

export function getHijriMonthLength(effectiveHijriDate: Date): number {
  const current = extractNumericParts(effectiveHijriDate);
  if (current.day >= 30) {
    return 30;
  }
  const probe30 = extractNumericParts(addCalendarDays(effectiveHijriDate, 30 - current.day));
  return probe30.month === current.month ? 30 : 29;
}

export function getMoonPhaseInfo(day: number, monthLength: number): MoonPhaseInfo {
  const safeLength = monthLength === 29 ? 29 : 30;
  const clampedDay = Math.max(1, Math.min(safeLength, day));
  const fraction = Math.max(0, Math.min(1, clampedDay / safeLength));

  let id: MoonPhaseId;
  if (clampedDay === 1 || clampedDay >= 29) {
    id = "new";
  } else if (clampedDay <= 6) {
    id = "waxing-crescent";
  } else if (clampedDay <= 9) {
    id = "first-quarter";
  } else if (clampedDay <= 13) {
    id = "waxing-gibbous";
  } else if (clampedDay <= 16) {
    id = "full";
  } else if (clampedDay <= 20) {
    id = "waning-gibbous";
  } else if (clampedDay <= 23) {
    id = "last-quarter";
  } else {
    id = "waning-crescent";
  }

  return {
    id,
    fraction,
    name: MOON_PHASE_NAMES[id],
  };
}

function formatDaysCount(days: number): string {
  const safeDays = Math.max(1, Math.round(days));
  return safeDays === 1 ? "1 day" : `${safeDays} days`;
}

function findDaysUntilHijriMonthStart(effectiveHijriDate: Date, targetMonth: number): number {
  let offset = 1;
  while (offset <= 370) {
    const probe = extractNumericParts(addCalendarDays(effectiveHijriDate, offset));
    if (probe.month === targetMonth && probe.day === 1) {
      return offset;
    }
    if (probe.month === targetMonth && probe.day > 1) {
      const backOffset = offset - (probe.day - 1);
      if (backOffset >= 1) {
        return backOffset;
      }
    }

    const monthsAway = (targetMonth - probe.month + 12) % 12;
    offset += monthsAway >= 2 ? 25 : 1;
  }
  return 1;
}

export function getHijriMilestoneCountdown(effectiveHijriDate: Date): HijriMilestoneCountdown {
  const current = extractNumericParts(effectiveHijriDate);

  if (current.month === 9) {
    const monthLength = getHijriMonthLength(effectiveHijriDate);
    const daysRemaining = findDaysUntilHijriMonthStart(effectiveHijriDate, 10);
    return {
      target: "eid-al-fitr",
      daysRemaining,
      fraction: Math.max(0, Math.min(1, current.day / monthLength)),
      daysLabel: formatDaysCount(daysRemaining),
      untilLabel: "Until Eid al-Fitr",
    };
  }

  const daysRemaining = findDaysUntilHijriMonthStart(effectiveHijriDate, 9);
  const lunarYearDays = 354;
  return {
    target: "ramadan",
    daysRemaining,
    fraction: Math.max(0, Math.min(1, 1 - daysRemaining / lunarYearDays)),
    daysLabel: formatDaysCount(daysRemaining),
    untilLabel: "Until Ramadan",
  };
}

function formatHijriTokens(date: Date): { day: string; month: string; year: string } {
  const parts = HIJRI_LONG_FORMATTER.formatToParts(date);
  return {
    day: parts.find((p) => p.type === "day")?.value ?? "",
    month: parts.find((p) => p.type === "month")?.value ?? "",
    year: parts.find((p) => p.type === "year")?.value ?? "",
  };
}

export function formatHijriDate(date: Date): string {
  const { day, month, year } = formatHijriTokens(date);
  return `${day} ${month} ${year}`.trim();
}

export function formatHijriDateWithEra(date: Date): string {
  return `${formatHijriDate(date)} AH`;
}

export function formatHijriShortDate(date: Date): string {
  const { day, month } = formatHijriTokens(date);
  return `${day} ${month}`.trim();
}

export function formatGregorianSubtitle(date: Date): string {
  return GREGORIAN_LONG_FORMATTER.format(date);
}

export function formatGregorianCompactDate(date: Date): string {
  return GREGORIAN_COMPACT_FORMATTER.format(date);
}

export function resolveHijriDisplay(
  now: Date,
  todayMaghrib: Date | null,
  settings: HijriFormatSettings,
): HijriDisplayInfo {
  const nextMidnight = getNextLocalMidnight(now);
  let maghribOffset = 0;
  let usedMaghribRollover = false;
  let nextRolloverAt = nextMidnight;

  if (settings.hijriDayStart === "maghrib" && todayMaghrib !== null) {
    if (now.getTime() >= todayMaghrib.getTime()) {
      maghribOffset = 1;
      usedMaghribRollover = true;
      nextRolloverAt = nextMidnight;
    } else if (todayMaghrib.getTime() < nextMidnight.getTime()) {
      nextRolloverAt = todayMaghrib;
    }
  }

  const effectiveHijriDate = addCalendarDays(now, settings.hijriAdjustment + maghribOffset);
  const parts = extractNumericParts(effectiveHijriDate);
  const monthLength = getHijriMonthLength(effectiveHijriDate);
  const moonPhase = getMoonPhaseInfo(parts.day, monthLength);
  const milestone = getHijriMilestoneCountdown(effectiveHijriDate);

  return {
    hijriTitle: formatHijriDate(effectiveHijriDate),
    hijriTitleWithEra: formatHijriDateWithEra(effectiveHijriDate),
    hijriShortTitle: formatHijriShortDate(effectiveHijriDate),
    gregorianSubtitle: formatGregorianSubtitle(now),
    gregorianCompactDate: formatGregorianCompactDate(now),
    parts,
    monthLength,
    moonPhase,
    milestone,
    usedMaghribRollover,
    nextRolloverAt,
  };
}
