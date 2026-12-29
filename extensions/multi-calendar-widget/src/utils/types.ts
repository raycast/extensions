export type FirstDayOfWeek = "saturday" | "sunday" | "monday" | "friday";
export type WeekendPreset = "fri" | "thu-fri" | "fri-sat" | "sat-sun" | "sun" | "none";
export type CalendarSystem = "persian" | "islamic" | "gregorian";
export type CalendarSlot = CalendarSystem | "none";
export type AppLanguage = "en" | "fa" | "ar";
export type WidgetSize = "compact" | "medium" | "wide";
export type WidgetClickAction = "calendar" | "today" | "copy";
export type NumeralStyle = "auto" | "calendar" | "latin" | "persian" | "arabic";
export type AppTheme = "auto" | "classic" | "light" | "dark";
export type CardFont =
  "vazir" | "system" | "yekan" | "nazanin" | "mitra" | "nastaliq" | "noto-arabic" | "ibm-arabic" | "tajawal" | "arabic";
export type ResolvedTheme = "classic" | "light" | "dark";
export type SeasonKey = "spring" | "summer" | "autumn" | "winter";
export const ADDITIONAL_HOLIDAY_COUNTRIES = [
  "AR",
  "AT",
  "AU",
  "BE",
  "BR",
  "CA",
  "CH",
  "CL",
  "CN",
  "CO",
  "CZ",
  "DE",
  "DK",
  "ES",
  "FI",
  "FR",
  "GR",
  "HK",
  "ID",
  "IE",
  "IL",
  "IN",
  "IT",
  "JP",
  "KR",
  "MX",
  "NL",
  "NO",
  "NZ",
  "PH",
  "PK",
  "PL",
  "PT",
  "SE",
  "SG",
  "TH",
  "TR",
  "TW",
  "VN",
  "ZA",
] as const;
export type CountryCode =
  | "IR"
  | "SA"
  | "EG"
  | "IQ"
  | "JO"
  | "AE"
  | "QA"
  | "KW"
  | "US"
  | "GB"
  | "NONE"
  | (typeof ADDITIONAL_HOLIDAY_COUNTRIES)[number];

export interface HolidayEvent {
  title: string;
  isHoliday: boolean;
  country: Exclude<CountryCode, "NONE">;
  calendar: CalendarSystem;
}

export interface SeasonalPalette {
  key: SeasonKey;
  label: Record<AppLanguage, string>;
  cardBg: string;
  cardBorder: string;
  headerBg: string;
  headerText: string;
  weekendHeaderText: string;
  titleText: string;
  subText: string;
  cellBg: string;
  cellBorder: string;
  cellText: string;
  todayBg: string;
  todayBorder: string;
  todayText: string;
  accentHex: string;
}

export interface PersianDateInfo {
  fullFormatted: string;
  shortFormatted: string;
  weekday: string;
  day: string;
  month: string;
  monthNumber: number;
  year: string;
  yearNumber: number;
  isLeapYear: boolean;
  season: string;
  dayOfYear: number;
  daysRemainingInYear: number;
}

export interface IslamicDateInfo {
  fullFormatted: string;
  shortFormatted: string;
  weekday: string;
  day: string;
  month: string;
  monthNumber: number;
  year: string;
  yearNumber: number;
  hijriOffsetApplied: number;
}

export interface GregorianDateInfo {
  fullFormatted: string;
  isoFormatted: string;
  shortFormatted: string;
  weekday: string;
  day: string;
  month: string;
  monthNumber: number;
  year: string;
  yearNumber: number;
  isLeapYear: boolean;
}

export interface LocalizedDateEntry {
  calendar: CalendarSystem;
  label: string;
  day: number;
  dayFormatted: string;
  monthNumber: number;
  monthName: string;
  year: number;
  yearFormatted: string;
  weekday: string;
  fullFormatted: string;
  shortWeekdayAndDate: string;
  weekdayDayMonth: string;
  numericFormatted: string;
  dayOfYearFraction: number;
  monthProgressFraction: number;
}

export interface PrioritizedSegment {
  text: string;
  required?: boolean;
}

export interface SeasonInfo {
  name: string;
  englishName: string;
  months: string[];
  totalDays: number;
  dayInSeason: number;
  progressPercent: number;
}

export interface MultiCalendarCell {
  primaryDay: number;
  primaryDayFormatted: string;
  secondaryDayFormatted: string;
  tertiaryDayFormatted: string;
  isCurrentMonth: boolean;
  isToday: boolean;
  isFriday: boolean;
  isWeekend: boolean;
  isHoliday: boolean;
  holidays: HolidayEvent[];
  holidaySummary: string;
  weekdayLabel: string;
  weekdayIndex: number;
  jsDay: number;
  fullDate: Date;
  persianFormatted: string;
  islamicFormatted: string;
  gregorianFormatted: string;
  persianNumeric: string;
  islamicNumeric: string;
  gregorianNumeric: string;
}

export interface MultiCalendarMonthData {
  primaryCalendar: CalendarSystem;
  secondaryCalendar: CalendarSlot;
  tertiaryCalendar: CalendarSlot;
  language: AppLanguage;
  numeralStyle: NumeralStyle;
  year: number;
  yearFormatted: string;
  month: number;
  monthName: string;
  totalDays: number;
  secondarySpan: string;
  tertiarySpan: string;
  seasonKey: SeasonKey;
  seasonPalette: SeasonalPalette;
  weekdayHeaders: Array<{
    key: string;
    label: string;
    shortLabel: string;
    jsDay: number;
  }>;
  days: MultiCalendarCell[];
  gridCells: MultiCalendarCell[];
  monthHolidaysCount: number;
  monthHolidaySummary: string;
  isRtl: boolean;
}

const VALID_LANGUAGES = new Set<AppLanguage>(["en", "fa", "ar"]);
const VALID_CALENDARS = new Set<CalendarSystem>(["persian", "islamic", "gregorian"]);
const VALID_NUMERALS = new Set<NumeralStyle>(["auto", "calendar", "latin", "persian", "arabic"]);
const VALID_THEMES = new Set<AppTheme>(["auto", "classic", "light", "dark"]);
const VALID_FIRST_DAYS = new Set<FirstDayOfWeek>(["saturday", "sunday", "monday", "friday"]);
const VALID_WEEKENDS = new Set<WeekendPreset>(["fri", "thu-fri", "fri-sat", "sat-sun", "sun", "none"]);
const VALID_COUNTRIES = new Set<CountryCode>([
  "IR",
  "SA",
  "EG",
  "IQ",
  "JO",
  "AE",
  "QA",
  "KW",
  "US",
  "GB",
  "NONE",
  ...ADDITIONAL_HOLIDAY_COUNTRIES,
]);

export function sanitizeLanguage(value: unknown): AppLanguage {
  return typeof value === "string" && VALID_LANGUAGES.has(value as AppLanguage) ? (value as AppLanguage) : "en";
}

export function sanitizeCalendarSystem(value: unknown, fallback: CalendarSystem = "persian"): CalendarSystem {
  return typeof value === "string" && VALID_CALENDARS.has(value as CalendarSystem)
    ? (value as CalendarSystem)
    : fallback;
}

export function sanitizeCalendarSlot(value: unknown, fallback: CalendarSlot = "none"): CalendarSlot {
  if (value === "none") return "none";
  return typeof value === "string" && VALID_CALENDARS.has(value as CalendarSystem) ? (value as CalendarSlot) : fallback;
}

export function sanitizeNumeralStyle(value: unknown, fallback: NumeralStyle = "auto"): NumeralStyle {
  return typeof value === "string" && VALID_NUMERALS.has(value as NumeralStyle) ? (value as NumeralStyle) : fallback;
}

export function sanitizeTheme(value: unknown, fallback: AppTheme = "auto"): AppTheme {
  return typeof value === "string" && VALID_THEMES.has(value as AppTheme) ? (value as AppTheme) : fallback;
}

export function sanitizeFirstDayOfWeek(value: unknown, fallback: FirstDayOfWeek = "saturday"): FirstDayOfWeek {
  return typeof value === "string" && VALID_FIRST_DAYS.has(value as FirstDayOfWeek)
    ? (value as FirstDayOfWeek)
    : fallback;
}

export function sanitizeWeekendPreset(value: unknown, fallback: WeekendPreset = "fri"): WeekendPreset {
  return typeof value === "string" && VALID_WEEKENDS.has(value as WeekendPreset) ? (value as WeekendPreset) : fallback;
}

export function sanitizeCountryCode(value: unknown, fallback: CountryCode = "IR"): CountryCode {
  return typeof value === "string" && VALID_COUNTRIES.has(value as CountryCode) ? (value as CountryCode) : fallback;
}

export function sanitizeHijriOffset(value: unknown): number {
  const parsed = typeof value === "number" ? Math.trunc(value) : typeof value === "string" ? parseInt(value, 10) : 0;
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(-2, Math.min(2, parsed));
}

const VALID_WIDGET_SIZES = new Set<WidgetSize>(["compact", "medium", "wide"]);

export function sanitizeWidgetSize(value: unknown, fallback: WidgetSize = "medium"): WidgetSize {
  return typeof value === "string" && VALID_WIDGET_SIZES.has(value as WidgetSize) ? (value as WidgetSize) : fallback;
}

const VALID_CARD_FONTS = new Set<CardFont>([
  "vazir",
  "system",
  "yekan",
  "nazanin",
  "mitra",
  "nastaliq",
  "noto-arabic",
  "ibm-arabic",
  "tajawal",
  "arabic",
]);

export function sanitizeCardFont(value: unknown, fallback: CardFont = "vazir"): CardFont {
  return typeof value === "string" && VALID_CARD_FONTS.has(value as CardFont) ? (value as CardFont) : fallback;
}

const VALID_WIDGET_CLICK_ACTIONS = new Set<WidgetClickAction>(["calendar", "today", "copy"]);

export function sanitizeWidgetClickAction(value: unknown, fallback: WidgetClickAction = "calendar"): WidgetClickAction {
  return typeof value === "string" && VALID_WIDGET_CLICK_ACTIONS.has(value as WidgetClickAction)
    ? (value as WidgetClickAction)
    : fallback;
}
