export type WeekStandard = "iso" | "us";

export interface YearProgressMetrics {
  year: number;
  month: number;
  monthName: string;
  dayOfMonth: number;
  isLeapYear: boolean;
  totalDays: number;
  dayOfYear: number;
  daysRemaining: number;
  yearFraction: number;
  weekYear: number;
  weekNumber: number;
  totalWeeks: number;
  weeksRemaining: number;
  weekDayIndex: number;
  weekFraction: number;
  quarter: 1 | 2 | 3 | 4;
  quarterDay: number;
  quarterTotalDays: number;
  quarterDaysRemaining: number;
  quarterFraction: number;
  monthTotalDays: number;
  monthDaysRemaining: number;
  monthFraction: number;
}

const MS_PER_DAY = 86_400_000;

const MONTH_NAMES = [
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

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function utcDayTimestamp(year: number, monthIndex: number, day: number): number {
  return Date.UTC(year, monthIndex, day);
}

type WeekInfo = Pick<YearProgressMetrics, "weekYear" | "weekNumber" | "totalWeeks" | "weekDayIndex">;

function getIsoWeekInfo(year: number, monthIndex: number, day: number): WeekInfo {
  const date = new Date(utcDayTimestamp(year, monthIndex, day));
  const isoDay = date.getUTCDay() || 7; // Monday = 1 ... Sunday = 7

  // Move to nearest Thursday to determine the ISO week-year.
  const thursday = new Date(date.getTime());
  thursday.setUTCDate(date.getUTCDate() + 4 - isoDay);
  const isoYear = thursday.getUTCFullYear();

  const jan1OfIsoYear = utcDayTimestamp(isoYear, 0, 1);
  const weekNumber = Math.ceil(((thursday.getTime() - jan1OfIsoYear) / MS_PER_DAY + 1) / 7);

  // Dec 28 is always in the final ISO week of its year.
  const dec28 = new Date(utcDayTimestamp(isoYear, 11, 28));
  const dec28IsoDay = dec28.getUTCDay() || 7;
  const dec28Thursday = new Date(dec28.getTime());
  dec28Thursday.setUTCDate(dec28.getUTCDate() + 4 - dec28IsoDay);
  const totalWeeks = Math.ceil(((dec28Thursday.getTime() - jan1OfIsoYear) / MS_PER_DAY + 1) / 7);

  return {
    weekYear: isoYear,
    weekNumber,
    totalWeeks,
    weekDayIndex: isoDay,
  };
}

function getUsWeekInfo(year: number, dayOfYear: number, totalDays: number, date: Date): WeekInfo {
  const jan1Weekday = new Date(utcDayTimestamp(year, 0, 1)).getUTCDay(); // Sunday = 0 ... Saturday = 6
  const weekNumber = Math.floor((dayOfYear - 1 + jan1Weekday) / 7) + 1;
  const totalWeeks = Math.floor((totalDays - 1 + jan1Weekday) / 7) + 1;
  const weekDayIndex = date.getDay() + 1; // Sunday = 1 ... Saturday = 7

  return {
    weekYear: year,
    weekNumber,
    totalWeeks,
    weekDayIndex,
  };
}

export function getYearProgressMetrics(
  date: Date = new Date(),
  weekStandard: WeekStandard = "iso",
): YearProgressMetrics {
  const year = date.getFullYear();
  const monthIndex = date.getMonth();
  const dayOfMonth = date.getDate();

  const leap = isLeapYear(year);
  const totalDays = leap ? 366 : 365;

  const startOfYearUtc = utcDayTimestamp(year, 0, 1);
  const todayUtc = utcDayTimestamp(year, monthIndex, dayOfMonth);
  const dayOfYear = Math.floor((todayUtc - startOfYearUtc) / MS_PER_DAY) + 1;
  const daysRemaining = totalDays - dayOfYear;
  const yearFraction = dayOfYear / totalDays;

  const { weekYear, weekNumber, totalWeeks, weekDayIndex } =
    weekStandard === "us"
      ? getUsWeekInfo(year, dayOfYear, totalDays, date)
      : getIsoWeekInfo(year, monthIndex, dayOfMonth);
  // Count new week starts after today through December 31, even across ISO week-years.
  const weeksRemaining = Math.floor((daysRemaining + weekDayIndex - 1) / 7);
  const weekFraction = weekDayIndex / 7;

  const quarter = (Math.floor(monthIndex / 3) + 1) as 1 | 2 | 3 | 4;
  const quarterStartMonth = (quarter - 1) * 3;
  const quarterStartUtc = utcDayTimestamp(year, quarterStartMonth, 1);
  const nextQuarterStartUtc =
    quarter === 4 ? utcDayTimestamp(year + 1, 0, 1) : utcDayTimestamp(year, quarterStartMonth + 3, 1);
  const quarterTotalDays = Math.floor((nextQuarterStartUtc - quarterStartUtc) / MS_PER_DAY);
  const quarterDay = Math.floor((todayUtc - quarterStartUtc) / MS_PER_DAY) + 1;
  const quarterDaysRemaining = quarterTotalDays - quarterDay;
  const quarterFraction = quarterDay / quarterTotalDays;

  const monthTotalDays = getDaysInMonth(year, monthIndex);
  const monthDaysRemaining = monthTotalDays - dayOfMonth;
  const monthFraction = dayOfMonth / monthTotalDays;

  return {
    year,
    month: monthIndex + 1,
    monthName: MONTH_NAMES[monthIndex],
    dayOfMonth,
    isLeapYear: leap,
    totalDays,
    dayOfYear,
    daysRemaining,
    yearFraction,
    weekYear,
    weekNumber,
    totalWeeks,
    weeksRemaining,
    weekDayIndex,
    weekFraction,
    quarter,
    quarterDay,
    quarterTotalDays,
    quarterDaysRemaining,
    quarterFraction,
    monthTotalDays,
    monthDaysRemaining,
    monthFraction,
  };
}

export function formatPercent(fraction: number, decimalPlaces: 0 | 1 = 0): string {
  const clamped = Math.max(0, Math.min(1, fraction));
  if (clamped >= 1) {
    return decimalPlaces === 1 ? "100.0%" : "100%";
  }

  if (decimalPlaces === 1) {
    const value = Math.min(99.9, Number((clamped * 100).toFixed(1)));
    return `${value.toFixed(1)}%`;
  }

  const value = Math.min(99, Math.round(clamped * 100));
  return `${value}%`;
}

export function buildDotBar(fraction: number, dotCount: number = 10): string {
  const safeCount = Math.max(1, Math.floor(dotCount));
  const clamped = Math.max(0, Math.min(1, fraction));
  const filled = clamped >= 1 ? safeCount : Math.min(safeCount - 1, Math.max(0, Math.round(clamped * safeCount)));
  return "●".repeat(filled) + "○".repeat(safeCount - filled);
}

export function formatDays(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

export function formatWeekStarts({ year, weeksRemaining }: YearProgressMetrics): string {
  if (weeksRemaining === 0) return `Last week of ${year}`;
  const phrase = weeksRemaining === 1 ? "1 more week starts" : `${weeksRemaining} more weeks start`;
  return `${phrase} before the end of ${year}`;
}

export function formatWeekNumber({ year, weekYear, weekNumber }: YearProgressMetrics): string {
  return year === weekYear ? `W${weekNumber}` : `${weekYear}-W${weekNumber}`;
}

export function formatYearSummary(metrics: YearProgressMetrics, decimalPlaces: 0 | 1 = 0): string {
  const percent = formatPercent(metrics.yearFraction, decimalPlaces);
  const weekYear = metrics.weekYear === metrics.year ? "" : ` (ISO ${metrics.weekYear})`;
  return `${metrics.year} Year Progress · ${percent} · Day ${metrics.dayOfYear} of ${metrics.totalDays} · ${formatDays(metrics.daysRemaining)} left · Week ${metrics.weekNumber} of ${metrics.totalWeeks}${weekYear} · Q${metrics.quarter}`;
}

export function formatChineseYearSummary(metrics: YearProgressMetrics, decimalPlaces: 0 | 1 = 0): string {
  const percent = formatPercent(metrics.yearFraction, decimalPlaces);
  const weekYear = metrics.weekYear === metrics.year ? "" : `${metrics.weekYear} 年`;
  const quarter = ["一", "二", "三", "四"][metrics.quarter - 1];
  return `${metrics.year} 年进度 ${percent}｜${metrics.dayOfYear} / ${metrics.totalDays} 天｜剩余 ${metrics.daysRemaining} 天｜${weekYear}第 ${metrics.weekNumber} 周｜第${quarter}季度`;
}

export function msUntilNextLocalMidnight(now: Date = new Date()): number {
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return Math.max(1_000, nextMidnight.getTime() - now.getTime());
}

export function watchLocalDate(onChange: (now: Date) => void): () => void {
  function refresh() {
    // A timer may fire late after sleep. Read the clock instead of advancing one day.
    const now = new Date();
    timer = setTimeout(refresh, msUntilNextLocalMidnight(now));
    onChange(now);
  }

  let timer = setTimeout(refresh, msUntilNextLocalMidnight());
  return () => clearTimeout(timer);
}
