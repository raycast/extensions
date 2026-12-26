import {
  getCalendarMonthBounds,
  getLocalTodayUtcNoon,
  getLocalizedDateEntry,
  isWeekendJsDay,
} from "./calendars";
import { getHolidaysForMultiDate } from "./holidays";
import {
  formatDigitsWithStyle,
  getMonthNameForCalendar,
  LOCALIZED_WEEKDAYS,
} from "./i18n";
import { getSeasonKeyForDate, SEASONAL_PALETTES } from "./themes";
import type {
  AppLanguage,
  CalendarSlot,
  CalendarSystem,
  CountryCode,
  FirstDayOfWeek,
  HolidayEvent,
  MultiCalendarCell,
  MultiCalendarMonthData,
  NumeralStyle,
  WeekendPreset,
} from "./types";

export * from "./types";
export * from "./themes";
export * from "./i18n";
export * from "./calendars";
export * from "./holidays";

function buildMultiCell(
  dayDate: Date,
  primaryCalendar: CalendarSystem,
  secondaryCalendar: CalendarSlot,
  tertiaryCalendar: CalendarSlot,
  language: AppLanguage,
  numeralStyle: NumeralStyle,
  hijriOffset: number,
  weekendDays: WeekendPreset,
  holidayCountry: CountryCode,
  isCurrentMonth: boolean,
  todayKey: string,
  extraGregorianMap: Record<string, HolidayEvent[]>,
): MultiCalendarCell {
  const p = getLocalizedDateEntry(
    "persian",
    dayDate,
    language,
    hijriOffset,
    numeralStyle === "calendar" || primaryCalendar === "persian"
      ? numeralStyle
      : "auto",
  );
  const i = getLocalizedDateEntry(
    "islamic",
    dayDate,
    language,
    hijriOffset,
    numeralStyle === "calendar" || primaryCalendar === "islamic"
      ? numeralStyle
      : "auto",
  );
  const g = getLocalizedDateEntry(
    "gregorian",
    dayDate,
    language,
    hijriOffset,
    numeralStyle === "calendar" || primaryCalendar === "gregorian"
      ? numeralStyle
      : "auto",
  );

  const byCal = { persian: p, islamic: i, gregorian: g };
  const primaryEntry = byCal[primaryCalendar];
  const secondaryEntry =
    secondaryCalendar !== "none" && secondaryCalendar !== primaryCalendar
      ? byCal[secondaryCalendar]
      : null;
  const tertiaryEntry =
    tertiaryCalendar !== "none" &&
    tertiaryCalendar !== primaryCalendar &&
    tertiaryCalendar !== secondaryCalendar
      ? byCal[tertiaryCalendar]
      : null;

  const dateKey = `${dayDate.getUTCFullYear()}-${dayDate.getUTCMonth()}-${dayDate.getUTCDate()}`;
  const jsDay = dayDate.getUTCDay();
  const isFriday = jsDay === 5;
  const isWeekend = isWeekendJsDay(jsDay, weekendDays);
  const holidays = getHolidaysForMultiDate(
    dayDate,
    holidayCountry,
    hijriOffset,
    extraGregorianMap,
  );
  const isHoliday = holidays.some((h) => h.isHoliday);

  return {
    primaryDay: primaryEntry.day,
    primaryDayFormatted: primaryEntry.dayFormatted,
    secondaryDayFormatted: secondaryEntry ? secondaryEntry.dayFormatted : "",
    tertiaryDayFormatted: tertiaryEntry ? tertiaryEntry.dayFormatted : "",
    isCurrentMonth,
    isToday: isCurrentMonth && dateKey === todayKey,
    isFriday,
    isWeekend,
    isHoliday,
    holidays,
    holidaySummary: holidays.map((h) => h.title).join(" · "),
    weekdayLabel: primaryEntry.weekday,
    weekdayIndex: (jsDay + 1) % 7,
    jsDay,
    fullDate: dayDate,
    persianFormatted: p.fullFormatted,
    islamicFormatted: i.fullFormatted,
    gregorianFormatted: g.fullFormatted,
    persianNumeric: p.numericFormatted,
    islamicNumeric: i.numericFormatted,
    gregorianNumeric: g.numericFormatted,
  };
}

function formatCalendarSpan(
  cal: CalendarSlot,
  primaryCalendar: CalendarSystem,
  excludeOther: CalendarSlot | null,
  startDate: Date,
  endDate: Date,
  language: AppLanguage,
  hijriOffset: number,
  numeralStyle: NumeralStyle = "auto",
): string {
  if (cal === "none" || cal === primaryCalendar || cal === excludeOther)
    return "";
  const spanNumeralStyle: NumeralStyle =
    numeralStyle === "calendar" ? "calendar" : "auto";
  const start = getLocalizedDateEntry(
    cal,
    startDate,
    language,
    hijriOffset,
    spanNumeralStyle,
  );
  const end = getLocalizedDateEntry(
    cal,
    endDate,
    language,
    hijriOffset,
    spanNumeralStyle,
  );
  if (start.monthNumber === end.monthNumber && start.year === end.year) {
    return `${start.monthName} ${end.yearFormatted}`;
  }
  if (start.year === end.year) {
    return `${start.monthName} - ${end.monthName} ${end.yearFormatted}`;
  }
  return `${start.monthName} ${start.yearFormatted} - ${end.monthName} ${end.yearFormatted}`;
}

export function generateMultiCalendarMonth(
  primaryCalendar: CalendarSystem,
  year: number,
  month: number,
  options: {
    secondaryCalendar?: CalendarSlot;
    tertiaryCalendar?: CalendarSlot;
    language?: AppLanguage;
    numeralStyle?: NumeralStyle;
    firstDayOfWeek?: FirstDayOfWeek;
    weekendDays?: WeekendPreset;
    hijriOffset?: number;
    holidayCountry?: CountryCode;
    extraGregorianMap?: Record<string, HolidayEvent[]>;
  } = {},
): MultiCalendarMonthData {
  const secondaryCalendar = options.secondaryCalendar ?? "gregorian";
  const tertiaryCalendar = options.tertiaryCalendar ?? "islamic";
  const language = options.language ?? "en";
  const numeralStyle = options.numeralStyle ?? "auto";
  const firstDayOfWeek = options.firstDayOfWeek ?? "saturday";
  const weekendDays = options.weekendDays ?? "fri";
  const hijriOffset = options.hijriOffset ?? 0;
  const holidayCountry = options.holidayCountry ?? "IR";
  const extraGregorianMap = options.extraGregorianMap ?? {};

  const safeMonth = Number.isFinite(month)
    ? Math.max(1, Math.min(12, Math.trunc(month)))
    : 1;
  const { startDate, totalDays } = getCalendarMonthBounds(
    primaryCalendar,
    year,
    safeMonth,
    hijriOffset,
  );
  const resolvedYear =
    primaryCalendar === "gregorian"
      ? startDate.getUTCFullYear()
      : getLocalizedDateEntry(
          primaryCalendar,
          startDate,
          language,
          hijriOffset,
          "auto",
        ).year;
  const endDate = new Date(startDate.getTime() + (totalDays - 1) * 86400000);
  const seasonKey = getSeasonKeyForDate(primaryCalendar, safeMonth, startDate);
  const seasonPalette = SEASONAL_PALETTES[seasonKey];

  const baseWeekdays = LOCALIZED_WEEKDAYS[language];
  let shiftCount = 0;
  if (firstDayOfWeek === "sunday") shiftCount = 1;
  else if (firstDayOfWeek === "monday") shiftCount = 2;
  else if (firstDayOfWeek === "friday") shiftCount = 6;
  const weekdayHeaders = [
    ...baseWeekdays.slice(shiftCount),
    ...baseWeekdays.slice(0, shiftCount),
  ];

  const firstDayJs = startDate.getUTCDay();
  const headerIdx = weekdayHeaders.findIndex((h) => h.jsDay === firstDayJs);
  const startOffset = headerIdx >= 0 ? headerIdx : 0;

  const todayUtc = getLocalTodayUtcNoon();
  const todayKey = `${todayUtc.getUTCFullYear()}-${todayUtc.getUTCMonth()}-${todayUtc.getUTCDate()}`;

  const days: MultiCalendarCell[] = [];
  let monthHolidaysCount = 0;
  const holidayBriefs: string[] = [];

  for (let d = 0; d < totalDays; d++) {
    const cellDate = new Date(startDate.getTime() + d * 86400000);
    const cell = buildMultiCell(
      cellDate,
      primaryCalendar,
      secondaryCalendar,
      tertiaryCalendar,
      language,
      numeralStyle,
      hijriOffset,
      weekendDays,
      holidayCountry,
      true,
      todayKey,
      extraGregorianMap,
    );
    if (cell.isHoliday) monthHolidaysCount++;
    if (cell.holidays.length > 0) {
      holidayBriefs.push(
        `${cell.primaryDayFormatted} ${cell.holidays[0].title}`,
      );
    }
    days.push(cell);
  }

  const gridCells: MultiCalendarCell[] = [];
  for (let i = startOffset; i > 0; i--) {
    const prevDate = new Date(startDate.getTime() - i * 86400000);
    gridCells.push(
      buildMultiCell(
        prevDate,
        primaryCalendar,
        secondaryCalendar,
        tertiaryCalendar,
        language,
        numeralStyle,
        hijriOffset,
        weekendDays,
        holidayCountry,
        false,
        todayKey,
        extraGregorianMap,
      ),
    );
  }
  gridCells.push(...days);

  const totalSlots = gridCells.length <= 35 ? 35 : 42;
  const trailingCount = totalSlots - gridCells.length;
  for (let i = 1; i <= trailingCount; i++) {
    const nextDate = new Date(endDate.getTime() + i * 86400000);
    gridCells.push(
      buildMultiCell(
        nextDate,
        primaryCalendar,
        secondaryCalendar,
        tertiaryCalendar,
        language,
        numeralStyle,
        hijriOffset,
        weekendDays,
        holidayCountry,
        false,
        todayKey,
        extraGregorianMap,
      ),
    );
  }

  const isRtl = language !== "en";
  return {
    primaryCalendar,
    secondaryCalendar,
    tertiaryCalendar,
    language,
    numeralStyle,
    year: resolvedYear,
    yearFormatted:
      primaryCalendar === "gregorian" && numeralStyle === "auto"
        ? String(resolvedYear)
        : formatDigitsWithStyle(
            resolvedYear,
            numeralStyle,
            language,
            primaryCalendar,
          ),
    month: safeMonth,
    monthName: getMonthNameForCalendar(primaryCalendar, safeMonth, language),
    totalDays,
    secondarySpan: formatCalendarSpan(
      secondaryCalendar,
      primaryCalendar,
      null,
      startDate,
      endDate,
      language,
      hijriOffset,
      numeralStyle,
    ),
    tertiarySpan: formatCalendarSpan(
      tertiaryCalendar,
      primaryCalendar,
      secondaryCalendar,
      startDate,
      endDate,
      language,
      hijriOffset,
      numeralStyle,
    ),
    seasonKey,
    seasonPalette,
    weekdayHeaders,
    days,
    gridCells,
    monthHolidaysCount,
    monthHolidaySummary: holidayBriefs.slice(0, 3).join(" · "),
    isRtl,
  };
}
