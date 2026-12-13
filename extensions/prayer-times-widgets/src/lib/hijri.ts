import { localizeDigits } from "./format";
import type { ArabicNumerals, HijriDayStart, Language } from "./types";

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
  gregorianShortSubtitle: string;
  gregorianCompactDate: string;
  parts: HijriDateParts;
  monthLength: number;
  moonPhase: MoonPhaseInfo;
  milestone: HijriMilestoneCountdown;
  usedMaghribRollover: boolean;
  nextRolloverAt: Date;
}

export interface HijriFormatSettings {
  language: Language;
  arabicNumerals: ArabicNumerals;
  hijriAdjustment: number;
  hijriDayStart: HijriDayStart;
}

const MOON_PHASE_NAMES_EN: Record<MoonPhaseId, string> = {
  new: "New Moon",
  "waxing-crescent": "Waxing Crescent",
  "first-quarter": "First Quarter",
  "waxing-gibbous": "Waxing Gibbous",
  full: "Full Moon",
  "waning-gibbous": "Waning Gibbous",
  "last-quarter": "Last Quarter",
  "waning-crescent": "Waning Crescent",
};

const MOON_PHASE_NAMES_AR: Record<MoonPhaseId, string> = {
  new: "محاق",
  "waxing-crescent": "هلال متزايد",
  "first-quarter": "تربيع أول",
  "waxing-gibbous": "أحدب متزايد",
  full: "بدر",
  "waning-gibbous": "أحدب متناقص",
  "last-quarter": "تربيع أخير",
  "waning-crescent": "هلال متناقص",
};

const HIJRI_NUMERIC_FORMATTER = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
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

/**
 * Extracts numeric Hijri date parts from the Umm al-Qura calendar.
 */
export function getHijriDateParts(date: Date, adjustmentDays = 0): HijriDateParts {
  return extractNumericParts(addCalendarDays(date, adjustmentDays));
}

/**
 * Returns true when the Umm al-Qura civil date (with optional moon-sighting adjustment) falls in Ramadan (month 9).
 */
export function isRamadanDate(date: Date, adjustmentDays = 0): boolean {
  return getHijriDateParts(date, adjustmentDays).month === 9;
}

/**
 * Computes the exact length (29 or 30 days) of the Umm al-Qura lunar month containing `effectiveHijriDate`.
 */
export function getHijriMonthLength(effectiveHijriDate: Date): number {
  const current = extractNumericParts(effectiveHijriDate);
  if (current.day >= 30) {
    return 30;
  }
  const probe30 = extractNumericParts(addCalendarDays(effectiveHijriDate, 30 - current.day));
  return probe30.month === current.month ? 30 : 29;
}

/**
 * Maps a Hijri lunar day (`1..30`) to one of 8 moon phases and a month progress fraction (`0..1`).
 */
export function getMoonPhaseInfo(day: number, monthLength: number, language: Language): MoonPhaseInfo {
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
    name: language === "ar" ? MOON_PHASE_NAMES_AR[id] : MOON_PHASE_NAMES_EN[id],
  };
}

/**
 * Formats a day count with proper English and Arabic pluralization.
 */
export function formatDaysCount(days: number, language: Language, arabicNumerals: ArabicNumerals): string {
  const safeDays = Math.max(1, Math.round(days));
  if (language === "ar") {
    let text: string;
    if (safeDays === 1) {
      text = "يوم واحد";
    } else if (safeDays === 2) {
      text = "يومان";
    } else if (safeDays >= 3 && safeDays <= 10) {
      text = `${safeDays} أيام`;
    } else if (safeDays >= 11 && safeDays <= 99) {
      text = `${safeDays} يوماً`;
    } else {
      text = `${safeDays} يوم`;
    }
    return localizeDigits(text, language, arabicNumerals);
  }
  return safeDays === 1 ? "1 day" : `${safeDays} days`;
}

/**
 * Finds the exact number of Umm al-Qura days from `effectiveHijriDate` until the next occurrence
 * of `(targetMonth, day = 1)`.
 */
function findDaysUntilHijriMonthStart(effectiveHijriDate: Date, targetMonth: number): number {
  let offset = 1;
  // Jump in 28-day steps while safely before target month, then step day-by-day.
  while (offset <= 370) {
    const probe = extractNumericParts(addCalendarDays(effectiveHijriDate, offset));
    if (probe.month === targetMonth && probe.day === 1) {
      return offset;
    }
    if (probe.month === targetMonth && probe.day > 1) {
      // Backtrack to day 1 of this targetMonth occurrence.
      const backOffset = offset - (probe.day - 1);
      if (backOffset >= 1) {
        return backOffset;
      }
    }

    // Estimate safe forward jump without overshooting day 1 of targetMonth.
    const monthsAway = (targetMonth - probe.month + 12) % 12;
    if (monthsAway >= 2) {
      offset += 25;
    } else {
      offset += 1;
    }
  }
  return 1;
}

/**
 * Computes the upcoming Islamic milestone countdown:
 * - Outside Ramadan: exact days remaining until 1 Ramadan, with annual ring progress (`1 - days / 354`).
 * - During Ramadan: exact days remaining until 1 Shawwal (Eid al-Fitr), with Ramadan ring progress.
 */
export function getHijriMilestoneCountdown(
  effectiveHijriDate: Date,
  language: Language,
  arabicNumerals: ArabicNumerals,
): HijriMilestoneCountdown {
  const current = extractNumericParts(effectiveHijriDate);

  if (current.month === 9) {
    const monthLength = getHijriMonthLength(effectiveHijriDate);
    const daysRemaining = findDaysUntilHijriMonthStart(effectiveHijriDate, 10);
    return {
      target: "eid-al-fitr",
      daysRemaining,
      fraction: Math.max(0, Math.min(1, current.day / monthLength)),
      daysLabel: formatDaysCount(daysRemaining, language, arabicNumerals),
      untilLabel: language === "ar" ? "حتى عيد الفطر" : "Until Eid al-Fitr",
    };
  }

  const daysRemaining = findDaysUntilHijriMonthStart(effectiveHijriDate, 9);
  const lunarYearDays = 354;
  return {
    target: "ramadan",
    daysRemaining,
    fraction: Math.max(0, Math.min(1, 1 - daysRemaining / lunarYearDays)),
    daysLabel: formatDaysCount(daysRemaining, language, arabicNumerals),
    untilLabel: language === "ar" ? "حتى رمضان" : "Until Ramadan",
  };
}

function getHijriLocale(language: Language, arabicNumerals: ArabicNumerals): string {
  if (language === "ar") {
    return arabicNumerals === "arab" ? "ar-SA-u-ca-islamic-umalqura-nu-arab" : "ar-SA-u-ca-islamic-umalqura-nu-latn";
  }
  return "en-u-ca-islamic-umalqura-nu-latn";
}

function getGregorianLocale(language: Language, arabicNumerals: ArabicNumerals): string {
  if (language === "ar") {
    return arabicNumerals === "arab" ? "ar-SA-u-ca-gregory-nu-arab" : "ar-SA-u-ca-gregory-nu-latn";
  }
  return "en-GB";
}

function formatHijriTokens(
  date: Date,
  language: Language,
  arabicNumerals: ArabicNumerals,
): { day: string; month: string; year: string } {
  const locale = getHijriLocale(language, arabicNumerals);
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const parts = formatter.formatToParts(date);
  return {
    day: parts.find((p) => p.type === "day")?.value ?? "",
    month: parts.find((p) => p.type === "month")?.value ?? "",
    year: parts.find((p) => p.type === "year")?.value ?? "",
  };
}

/**
 * Formats an Umm al-Qura Hijri date cleanly as `d MMMM yyyy` (e.g. "4 Rajab 1448" or "4 رجب 1448").
 */
export function formatHijriDate(date: Date, language: Language, arabicNumerals: ArabicNumerals): string {
  const { day, month, year } = formatHijriTokens(date, language, arabicNumerals);
  return `${day} ${month} ${year}`.trim();
}

/**
 * Formats an Umm al-Qura Hijri date with era suffix (`"4 Rajab 1448 AH"` / `"4 رجب 1448 هـ"`).
 */
export function formatHijriDateWithEra(date: Date, language: Language, arabicNumerals: ArabicNumerals): string {
  const base = formatHijriDate(date, language, arabicNumerals);
  const era = language === "ar" ? "هـ" : "AH";
  return `${base} ${era}`;
}

/**
 * Formats a compact Umm al-Qura Hijri date without year (`"4 Rajab"` / `"4 رجب"`).
 */
export function formatHijriShortDate(date: Date, language: Language, arabicNumerals: ArabicNumerals): string {
  const { day, month } = formatHijriTokens(date, language, arabicNumerals);
  return `${day} ${month}`.trim();
}

/**
 * Formats the Gregorian subtitle as `EEEE, d MMMM` (e.g. "Sunday, 13 December").
 */
export function formatGregorianSubtitle(date: Date, language: Language, arabicNumerals: ArabicNumerals): string {
  const locale = getGregorianLocale(language, arabicNumerals);
  const formatter = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const parts = formatter.formatToParts(date);
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  if (language === "ar") {
    return `${weekday}، ${day} ${month}`.trim();
  }
  return `${weekday}, ${day} ${month}`.trim();
}

/**
 * Formats a compact Gregorian subtitle (`"Sun, 13 Dec"` in English; `"الأحد، 13 ديسمبر"` in Arabic).
 */
export function formatGregorianShortSubtitle(date: Date, language: Language, arabicNumerals: ArabicNumerals): string {
  if (language === "ar") {
    return formatGregorianSubtitle(date, language, arabicNumerals);
  }
  const locale = getGregorianLocale(language, arabicNumerals);
  const formatter = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const parts = formatter.formatToParts(date);
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  return `${weekday}, ${day} ${month}`.trim();
}

/**
 * Formats a compact Gregorian date without weekday (`"13 Dec"` in English; `"13 ديسمبر"` in Arabic)
 * so two side-by-side ring gauges stay fully readable at 1/3 width (4 units).
 */
export function formatGregorianCompactDate(date: Date, language: Language, arabicNumerals: ArabicNumerals): string {
  const locale = getGregorianLocale(language, arabicNumerals);
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: language === "ar" ? "long" : "short",
  });
  const parts = formatter.formatToParts(date);
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  return `${day} ${month}`.trim();
}

/**
 * Resolves the Hijri date, Gregorian subtitle, lunar phase, Ramadan/Eid countdown, and next boundary timestamp.
 * When `hijriDayStart` is `"maghrib"` and `todayMaghrib` is available, advances the Hijri date at Maghrib.
 * When `todayMaghrib` is null (e.g., location not set), falls back cleanly to midnight rollover.
 */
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
  const moonPhase = getMoonPhaseInfo(parts.day, monthLength, settings.language);
  const milestone = getHijriMilestoneCountdown(effectiveHijriDate, settings.language, settings.arabicNumerals);

  return {
    hijriTitle: formatHijriDate(effectiveHijriDate, settings.language, settings.arabicNumerals),
    hijriTitleWithEra: formatHijriDateWithEra(effectiveHijriDate, settings.language, settings.arabicNumerals),
    hijriShortTitle: formatHijriShortDate(effectiveHijriDate, settings.language, settings.arabicNumerals),
    gregorianSubtitle: formatGregorianSubtitle(now, settings.language, settings.arabicNumerals),
    gregorianShortSubtitle: formatGregorianShortSubtitle(now, settings.language, settings.arabicNumerals),
    gregorianCompactDate: formatGregorianCompactDate(now, settings.language, settings.arabicNumerals),
    parts,
    monthLength,
    moonPhase,
    milestone,
    usedMaghribRollover,
    nextRolloverAt,
  };
}
