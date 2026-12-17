import { toGregorian, toHijri } from "hijri-converter";
import { firstMonth, monthStarts } from "./diyanet";

export type Calendar = "ummalqura" | "diyanet";

// Hijri month names
export const HIJRI_MONTHS = [
  { value: "1", name: "Muharram" },
  { value: "2", name: "Safar" },
  { value: "3", name: "Rabi al-Awwal" },
  { value: "4", name: "Rabi al-Thani" },
  { value: "5", name: "Jumada al-Awwal" },
  { value: "6", name: "Jumada al-Thani" },
  { value: "7", name: "Rajab" },
  { value: "8", name: "Shaban" },
  { value: "9", name: "Ramadan" },
  { value: "10", name: "Shawwal" },
  { value: "11", name: "Dhu al-Qidah" },
  { value: "12", name: "Dhu al-Hijjah" },
];

// Gregorian month names
export const GREGORIAN_MONTHS = [
  { value: "1", name: "January" },
  { value: "2", name: "February" },
  { value: "3", name: "March" },
  { value: "4", name: "April" },
  { value: "5", name: "May" },
  { value: "6", name: "June" },
  { value: "7", name: "July" },
  { value: "8", name: "August" },
  { value: "9", name: "September" },
  { value: "10", name: "October" },
  { value: "11", name: "November" },
  { value: "12", name: "December" },
];

// Day names
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface HijriDate {
  year: number;
  month: number;
  day: number;
}

export interface GregorianDate {
  year: number;
  month: number;
  day: number;
}

const ISLAMIC_EPOCH = 1948440; // Julian day number for 1 Muharram 1 AH

function isGregorianLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function getGregorianDaysInMonth(year: number, month: number): number {
  if (month === 2) return isGregorianLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function gregorianToJdn(gregorian: GregorianDate): number {
  const a = Math.floor((14 - gregorian.month) / 12);
  const y = gregorian.year + 4800 - a;
  const m = gregorian.month + 12 * a - 3;
  return (
    gregorian.day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

export function jdnToGregorian(jdn: number): GregorianDate {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return { year, month, day };
}

function hijriToJdnCivil(hijri: HijriDate): number {
  const monthDays = Math.ceil(29.5 * (hijri.month - 1));
  const yearDays = (hijri.year - 1) * 354 + Math.floor((3 + 11 * hijri.year) / 30);
  return hijri.day + monthDays + yearDays + ISLAMIC_EPOCH - 1;
}

function jdnToHijriCivil(jdn: number): HijriDate {
  const year = Math.floor((30 * (jdn - ISLAMIC_EPOCH) + 10646) / 10631);
  const firstDayOfYear = hijriToJdnCivil({ year, month: 1, day: 1 });
  const month = Math.min(12, Math.ceil((jdn - 29 - firstDayOfYear) / 29.5) + 1);
  const day = jdn - hijriToJdnCivil({ year, month, day: 1 }) + 1;
  return { year, month, day };
}

// First-day differences keep validation, the picker and both conversions in sync.
// The package covers 1356–1500 AH, plus the first day of 1501 as a sentinel.
function monthStart(year: number, month: number, calendar: Calendar): number {
  if (calendar === "diyanet") {
    const start = monthStarts[year * 12 + month - 1 - firstMonth];
    if (start !== undefined) return start;
  }
  if (year >= 1356 && year <= 1500) {
    const { gy, gm, gd } = toGregorian(year, month, 1);
    return gregorianToJdn({ year: gy, month: gm, day: gd });
  }
  return hijriToJdnCivil({ year, month, day: 1 });
}

export function calendarLabel(hijri: HijriDate, calendar: Calendar): string {
  const index = hijri.year * 12 + hijri.month - 1 - firstMonth;
  if (calendar === "diyanet" && index >= 0 && index < monthStarts.length - 1) return "Diyanet";
  return hijri.year >= 1356 && hijri.year <= 1500 ? "Umm al-Qura" : "Civil estimate";
}

export function getHijriDaysInMonth(year: number, month: number, calendar: Calendar): number {
  const next = month === 12 ? monthStart(year + 1, 1, calendar) : monthStart(year, month + 1, calendar);
  return next - monthStart(year, month, calendar);
}

export function convertHijriToGregorian(hijri: HijriDate, calendar: Calendar): GregorianDate {
  const { year, month, day } = hijri;
  if (
    !isValidYear(year) ||
    !isValidMonth(month) ||
    !Number.isInteger(day) ||
    day < 1 ||
    day > getHijriDaysInMonth(year, month, calendar)
  ) {
    throw new RangeError("Invalid Hijri date");
  }
  return jdnToGregorian(monthStart(year, month, calendar) + day - 1);
}

export function convertGregorianToHijri(gregorian: GregorianDate, calendar: Calendar): HijriDate {
  const { year, month, day } = gregorian;
  if (
    !isValidYear(year) ||
    !isValidMonth(month) ||
    !Number.isInteger(day) ||
    day < 1 ||
    day > getGregorianDaysInMonth(year, month)
  ) {
    throw new RangeError("Invalid Gregorian date");
  }
  const jdn = gregorianToJdn(gregorian);
  if (jdn < ISLAMIC_EPOCH) throw new RangeError("Choose a date on or after July 19, 622");
  if (calendar === "diyanet" && jdn >= monthStarts[0] && jdn < monthStarts[monthStarts.length - 1]) {
    const index = monthStarts.findLastIndex((start) => start <= jdn);
    const offset = firstMonth + index;
    return { year: Math.floor(offset / 12), month: (offset % 12) + 1, day: jdn - monthStarts[index] + 1 };
  }
  if (jdn < monthStart(1356, 1, calendar) || jdn >= monthStart(1501, 1, calendar)) return jdnToHijriCivil(jdn);
  const { hy, hm, hd } = toHijri(year, month, day);
  return { year: hy, month: hm, day: hd };
}

function isValidMonth(month: number) {
  return Number.isInteger(month) && month >= 1 && month <= 12;
}

export function isValidYear(year: number) {
  // Keep intermediate Julian day calculations within safe integer precision.
  return Number.isSafeInteger(year) && year >= 1 && Number.isSafeInteger((year + 4800) * 366 * 30);
}

export function parseYear(value: string) {
  const digits = value.trim().replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
  return /^\d+$/.test(digits) ? Number(digits) : NaN;
}

// Get formatted Hijri date string
export function formatHijriDate(hijri: HijriDate): string {
  const month = HIJRI_MONTHS[hijri.month - 1];
  return `${hijri.day} ${month.name} ${hijri.year} AH`;
}

// Get formatted Gregorian date string
export function formatGregorianDate(gregorian: GregorianDate, includeWeekday = true): string {
  const monthName = GREGORIAN_MONTHS[gregorian.month - 1]?.name ?? "Unknown";
  const dateLabel = `${monthName} ${gregorian.day}, ${gregorian.year}`;
  if (!includeWeekday) return dateLabel;
  return `${getDayName(gregorian)}, ${dateLabel}`;
}

// Get today's Gregorian date
export function getTodayGregorian(): GregorianDate {
  const today = new Date();
  return {
    year: today.getFullYear(),
    month: today.getMonth() + 1,
    day: today.getDate(),
  };
}

// Get day name for a date
export function getDayName(gregorian: GregorianDate): string {
  const jdn = gregorianToJdn(gregorian);
  const dayIndex = (jdn + 1) % 7;
  return DAY_NAMES[dayIndex];
}

export function numericDate({ year, month, day }: GregorianDate | HijriDate) {
  return [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}
