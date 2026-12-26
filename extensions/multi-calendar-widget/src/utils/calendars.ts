import {
  formatDigitsWithStyle,
  getCalendarLabel,
  getMonthNameForCalendar,
  getWeekdayNameForJsDay,
  PERSIAN_MONTHS,
  ISLAMIC_MONTHS,
  resolveNumeralStyleForCalendar,
  toEnglishDigits,
  toPersianDigits,
} from "./i18n";
import type {
  AppLanguage,
  CalendarSystem,
  GregorianDateInfo,
  IslamicDateInfo,
  LocalizedDateEntry,
  NumeralStyle,
  PersianDateInfo,
  SeasonInfo,
  WeekendPreset,
} from "./types";

/**
 * Reads the host OS local calendar date (Windows or macOS) and encodes it at
 * 12:00 UTC so downstream UTC-anchored formatters never shift across timezones.
 */
export function getLocalTodayUtcNoon(now: Date = new Date()): Date {
  const safe =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  return new Date(
    Date.UTC(safe.getFullYear(), safe.getMonth(), safe.getDate(), 12, 0, 0),
  );
}

function normalizeUtcDate(date: Date): Date {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return getLocalTodayUtcNoon();
  }
  return date;
}

export function isWeekendJsDay(
  jsDay: number,
  weekendDays: WeekendPreset = "fri",
): boolean {
  if (weekendDays === "none") return false;
  if (weekendDays === "fri") return jsDay === 5;
  if (weekendDays === "thu-fri") return jsDay === 4 || jsDay === 5;
  if (weekendDays === "fri-sat") return jsDay === 5 || jsDay === 6;
  if (weekendDays === "sat-sun") return jsDay === 6 || jsDay === 0;
  if (weekendDays === "sun") return jsDay === 0;
  return jsDay === 5;
}

export function isPersianLeapYear(year: number): boolean {
  const safeYear = Number.isFinite(year) ? Math.trunc(year) : 1405;
  const cycleRemainders = [1, 5, 9, 13, 17, 22, 26, 30];
  const mod33 = ((safeYear % 33) + 33) % 33;
  return cycleRemainders.includes(mod33);
}

export function getDaysInPersianMonth(year: number, month: number): number {
  const safeMonth = Number.isFinite(month) ? Math.trunc(month) : 1;
  if (safeMonth >= 1 && safeMonth <= 6) return 31;
  if (safeMonth >= 7 && safeMonth <= 11) return 30;
  if (safeMonth === 12) return isPersianLeapYear(year) ? 30 : 29;
  return 30;
}

export function jalaliToGregorian(
  jy: number,
  jm: number,
  jd: number,
): { gy: number; gm: number; gd: number; date: Date } {
  const safeJy = Number.isFinite(jy)
    ? Math.max(1, Math.min(3000, Math.trunc(jy)))
    : 1405;
  const safeJm = Number.isFinite(jm)
    ? Math.max(1, Math.min(12, Math.trunc(jm)))
    : 1;
  const maxDay = getDaysInPersianMonth(safeJy, safeJm);
  const safeJd = Number.isFinite(jd)
    ? Math.max(1, Math.min(maxDay, Math.trunc(jd)))
    : 1;

  const gy = safeJy <= 979 ? 621 : 1600;
  const jy2 = safeJy <= 979 ? safeJy : safeJy - 979;
  let days =
    365 * jy2 +
    Math.floor(jy2 / 33) * 8 +
    Math.floor(((jy2 % 33) + 3) / 4) +
    78 +
    safeJd +
    (safeJm < 7 ? (safeJm - 1) * 31 : (safeJm - 7) * 30 + 186);

  let gyear = gy + 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gyear += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gyear += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gyear += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }

  const isLeapG = (gyear % 4 === 0 && gyear % 100 !== 0) || gyear % 400 === 0;
  const salA = [
    0,
    31,
    isLeapG ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  let gm = 0;
  while (gm < 12 && days >= salA[gm + 1]) {
    days -= salA[gm + 1];
    gm++;
  }
  const gmonth = gm + 1;
  const gday = days + 1;
  return {
    gy: gyear,
    gm: gmonth,
    gd: gday,
    date: new Date(Date.UTC(gyear, gmonth - 1, gday, 12, 0, 0)),
  };
}

export function getPersianDate(
  date: Date,
  usePersianDigits = true,
): PersianDateInfo {
  const safeDate = normalizeUtcDate(date);
  const formatter = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: "UTC",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const parts = formatter.formatToParts(safeDate);
  const weekday = parts.find((p) => p.type === "weekday")?.value || "";
  const monthName = parts.find((p) => p.type === "month")?.value || "";
  const dayNum =
    parseInt(
      toEnglishDigits(parts.find((p) => p.type === "day")?.value || "1"),
      10,
    ) || 1;
  const yearNum =
    parseInt(
      toEnglishDigits(parts.find((p) => p.type === "year")?.value || "1405"),
      10,
    ) || 1405;

  let monthIndex = PERSIAN_MONTHS.findIndex(
    (m) => m === monthName || monthName.includes(m),
  );
  if (monthIndex === -1) {
    const numVal = parseInt(
      toEnglishDigits(
        new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
          timeZone: "UTC",
          month: "numeric",
        }).format(safeDate),
      ),
      10,
    );
    monthIndex = numVal >= 1 && numVal <= 12 ? numVal - 1 : 0;
  }
  const monthNum = monthIndex + 1;
  const cleanMonth = PERSIAN_MONTHS[monthIndex] || monthName;
  const dayOfYear =
    monthNum <= 6
      ? (monthNum - 1) * 31 + dayNum
      : 6 * 31 + (monthNum - 7) * 30 + dayNum;
  const isLeap = isPersianLeapYear(yearNum);
  const totalYearDays = isLeap ? 366 : 365;
  const season =
    monthNum <= 3
      ? "بهار"
      : monthNum <= 6
        ? "تابستان"
        : monthNum <= 9
          ? "پاییز"
          : "زمستان";

  const dayStr = usePersianDigits ? toPersianDigits(dayNum) : String(dayNum);
  const yearStr = usePersianDigits ? toPersianDigits(yearNum) : String(yearNum);
  const monthPad = String(monthNum).padStart(2, "0");
  const dayPad = String(dayNum).padStart(2, "0");
  const shortRaw = `${yearNum}/${monthPad}/${dayPad}`;

  return {
    fullFormatted: `${weekday}، ${dayStr} ${cleanMonth} ${yearStr}`,
    shortFormatted: usePersianDigits ? toPersianDigits(shortRaw) : shortRaw,
    weekday,
    day: dayStr,
    month: cleanMonth,
    monthNumber: monthNum,
    year: yearStr,
    yearNumber: yearNum,
    isLeapYear: isLeap,
    season,
    dayOfYear,
    daysRemainingInYear: Math.max(0, totalYearDays - dayOfYear),
  };
}

export function getIslamicDate(
  date: Date,
  offsetDays = 0,
  usePersianDigits = true,
): IslamicDateInfo {
  const safeDate = normalizeUtcDate(date);
  const safeOffset = Number.isFinite(offsetDays) ? Math.trunc(offsetDays) : 0;
  const adjustedDate = new Date(safeDate.getTime() + safeOffset * 86400000);
  const formatter = new Intl.DateTimeFormat("fa-IR-u-ca-islamic-umalqura", {
    timeZone: "UTC",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const parts = formatter.formatToParts(adjustedDate);
  const weekday = parts.find((p) => p.type === "weekday")?.value || "";
  const rawMonth = parts.find((p) => p.type === "month")?.value || "";
  const dayNum =
    parseInt(
      toEnglishDigits(parts.find((p) => p.type === "day")?.value || "1"),
      10,
    ) || 1;
  const yearNum =
    parseInt(
      toEnglishDigits(parts.find((p) => p.type === "year")?.value || "1448"),
      10,
    ) || 1448;

  let monthIndex = ISLAMIC_MONTHS.findIndex(
    (m) => rawMonth.includes(m.replace("‌", "")) || m.includes(rawMonth),
  );
  if (monthIndex === -1) {
    const numVal = parseInt(
      toEnglishDigits(
        new Intl.DateTimeFormat("fa-IR-u-ca-islamic-umalqura", {
          timeZone: "UTC",
          month: "numeric",
        }).format(adjustedDate),
      ),
      10,
    );
    monthIndex = numVal >= 1 && numVal <= 12 ? numVal - 1 : 0;
  }
  const cleanMonth = ISLAMIC_MONTHS[monthIndex] || rawMonth;
  const monthNum = monthIndex + 1;

  const dayStr = usePersianDigits ? toPersianDigits(dayNum) : String(dayNum);
  const yearStr = usePersianDigits ? toPersianDigits(yearNum) : String(yearNum);
  const monthPad = String(monthNum).padStart(2, "0");
  const dayPad = String(dayNum).padStart(2, "0");
  const shortRaw = `${yearNum}/${monthPad}/${dayPad}`;

  return {
    fullFormatted:
      "\u200F" + dayStr + " \u200F" + cleanMonth + " \u200F" + yearStr,
    shortFormatted: usePersianDigits ? toPersianDigits(shortRaw) : shortRaw,
    weekday,
    day: dayStr,
    month: cleanMonth,
    monthNumber: monthNum,
    year: yearStr,
    yearNumber: yearNum,
    hijriOffsetApplied: safeOffset,
  };
}

export function getGregorianDate(date: Date): GregorianDateInfo {
  const safeDate = normalizeUtcDate(date);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const parts = formatter.formatToParts(safeDate);
  const weekday = parts.find((p) => p.type === "weekday")?.value || "";
  const month = parts.find((p) => p.type === "month")?.value || "";
  const day = parts.find((p) => p.type === "day")?.value || "1";
  const year = parts.find((p) => p.type === "year")?.value || "2026";
  const dayNum = parseInt(day, 10) || 1;
  const yearNum = parseInt(year, 10) || 2026;
  const monthNum = safeDate.getUTCMonth() + 1;
  const monthPad = String(monthNum).padStart(2, "0");
  const dayPad = String(dayNum).padStart(2, "0");
  const isLeap =
    (yearNum % 4 === 0 && yearNum % 100 !== 0) || yearNum % 400 === 0;

  return {
    fullFormatted: `${weekday}, ${dayNum} ${month} ${yearNum}`,
    isoFormatted: `${yearNum}-${monthPad}-${dayPad}`,
    shortFormatted: `${yearNum}/${monthPad}/${dayPad}`,
    weekday,
    day,
    month,
    monthNumber: monthNum,
    year,
    yearNumber: yearNum,
    isLeapYear: isLeap,
  };
}

export function getSeasonInfo(month: number, day = 1, year = 1405): SeasonInfo {
  const safeMonth = Math.max(1, Math.min(12, Math.trunc(month) || 1));
  const safeDay = Math.max(1, Math.min(31, Math.trunc(day) || 1));
  const isLeap = isPersianLeapYear(year);
  if (safeMonth <= 3) {
    const dayInSeason = (safeMonth - 1) * 31 + safeDay;
    return {
      name: "بهار",
      englishName: "Spring",
      months: ["فروردین", "اردیبهشت", "خرداد"],
      totalDays: 93,
      dayInSeason,
      progressPercent: Math.round((dayInSeason / 93) * 100),
    };
  }
  if (safeMonth <= 6) {
    const dayInSeason = (safeMonth - 4) * 31 + safeDay;
    return {
      name: "تابستان",
      englishName: "Summer",
      months: ["تیر", "مرداد", "شهریور"],
      totalDays: 93,
      dayInSeason,
      progressPercent: Math.round((dayInSeason / 93) * 100),
    };
  }
  if (safeMonth <= 9) {
    const dayInSeason = (safeMonth - 7) * 30 + safeDay;
    return {
      name: "پاییز",
      englishName: "Autumn",
      months: ["مهر", "آبان", "آذر"],
      totalDays: 90,
      dayInSeason,
      progressPercent: Math.round((dayInSeason / 90) * 100),
    };
  }
  const dayInSeason = (safeMonth - 10) * 30 + safeDay;
  const totalDays = isLeap ? 90 : 89;
  return {
    name: "زمستان",
    englishName: "Winter",
    months: ["دی", "بهمن", "اسفند"],
    totalDays,
    dayInSeason,
    progressPercent: Math.round((dayInSeason / totalDays) * 100),
  };
}

export function getLocalizedDateEntry(
  cal: CalendarSystem,
  date: Date,
  language: AppLanguage,
  hijriOffset = 0,
  numeralStyle: NumeralStyle = "auto",
): LocalizedDateEntry {
  const safeDate = normalizeUtcDate(date);
  const weekday = getWeekdayNameForJsDay(safeDate.getUTCDay(), language);
  const effectiveNumeralStyle = resolveNumeralStyleForCalendar(
    numeralStyle,
    cal,
  );
  const fmt = (val: string | number) =>
    formatDigitsWithStyle(val, effectiveNumeralStyle, language, cal);

  if (cal === "persian") {
    const p = getPersianDate(safeDate, false);
    const dayNum = parseInt(p.day, 10) || 1;
    const monthName = getMonthNameForCalendar(
      "persian",
      p.monthNumber,
      language,
    );
    const dayStr = fmt(dayNum);
    const yearStr = fmt(p.yearNumber);
    const rawNum = `${p.yearNumber}/${String(p.monthNumber).padStart(2, "0")}/${String(dayNum).padStart(2, "0")}`;
    const numericFormatted = fmt(rawNum);
    const totalYearDays = p.isLeapYear ? 366 : 365;
    const monthDays = getDaysInPersianMonth(p.yearNumber, p.monthNumber);
    return {
      calendar: "persian",
      label: getCalendarLabel("persian", language),
      day: dayNum,
      dayFormatted: dayStr,
      monthNumber: p.monthNumber,
      monthName,
      year: p.yearNumber,
      yearFormatted: yearStr,
      weekday,
      fullFormatted:
        language === "en"
          ? `${weekday}, ${dayStr} ${monthName} ${yearStr}`
          : `${weekday}، ${dayStr} ${monthName} ${yearStr}`,
      shortWeekdayAndDate: `${weekday} ${numericFormatted}`,
      weekdayDayMonth: `${weekday} ${dayStr} ${monthName}`,
      numericFormatted,
      dayOfYearFraction: Math.min(
        1,
        Math.max(0.02, p.dayOfYear / totalYearDays),
      ),
      monthProgressFraction: Math.min(1, Math.max(0.03, dayNum / monthDays)),
    };
  }

  if (cal === "islamic") {
    const i = getIslamicDate(safeDate, hijriOffset, false);
    const dayNum = parseInt(i.day, 10) || 1;
    const monthName = getMonthNameForCalendar(
      "islamic",
      i.monthNumber,
      language,
    );
    const dayStr = fmt(dayNum);
    const yearStr = fmt(i.yearNumber);
    const rawNum = `${i.yearNumber}/${String(i.monthNumber).padStart(2, "0")}/${String(dayNum).padStart(2, "0")}`;
    const numericFormatted = fmt(rawNum);
    const dayOfYearApprox = (i.monthNumber - 1) * 29.5 + dayNum;
    return {
      calendar: "islamic",
      label: getCalendarLabel("islamic", language),
      day: dayNum,
      dayFormatted: dayStr,
      monthNumber: i.monthNumber,
      monthName,
      year: i.yearNumber,
      yearFormatted: yearStr,
      weekday,
      fullFormatted:
        language === "en"
          ? `${weekday}, ${dayStr} ${monthName} ${yearStr}`
          : `${weekday}، ${dayStr} ${monthName} ${yearStr}`,
      shortWeekdayAndDate: `${weekday} ${numericFormatted}`,
      weekdayDayMonth: `${weekday} ${dayStr} ${monthName}`,
      numericFormatted,
      dayOfYearFraction: Math.min(1, Math.max(0.02, dayOfYearApprox / 354)),
      monthProgressFraction: Math.min(1, Math.max(0.03, dayNum / 30)),
    };
  }

  const g = getGregorianDate(safeDate);
  const dayNum = parseInt(g.day, 10) || 1;
  const monthName = getMonthNameForCalendar(
    "gregorian",
    g.monthNumber,
    language,
  );
  const dayStr = fmt(dayNum);
  const yearStr = fmt(g.yearNumber);
  const isoRaw = `${g.yearNumber}-${String(g.monthNumber).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
  const numericFormatted = fmt(isoRaw);
  const startOfYear = new Date(Date.UTC(g.yearNumber, 0, 1, 12, 0, 0));
  const dayOfYear = Math.max(
    1,
    Math.round((safeDate.getTime() - startOfYear.getTime()) / 86400000) + 1,
  );
  const daysInMonth = new Date(
    Date.UTC(g.yearNumber, g.monthNumber, 0),
  ).getUTCDate();
  return {
    calendar: "gregorian",
    label: getCalendarLabel("gregorian", language),
    day: dayNum,
    dayFormatted: dayStr,
    monthNumber: g.monthNumber,
    monthName,
    year: g.yearNumber,
    yearFormatted: yearStr,
    weekday,
    fullFormatted:
      language === "en"
        ? `${weekday}, ${dayStr} ${monthName} ${yearStr}`
        : `${weekday}، ${dayStr} ${monthName} ${yearStr}`,
    shortWeekdayAndDate: `${weekday} ${numericFormatted}`,
    weekdayDayMonth: `${weekday} ${dayStr} ${monthName}`,
    numericFormatted,
    dayOfYearFraction: Math.min(
      1,
      Math.max(0.02, dayOfYear / (g.isLeapYear ? 366 : 365)),
    ),
    monthProgressFraction: Math.min(1, Math.max(0.03, dayNum / daysInMonth)),
  };
}

export function resolvePrimaryYearMonth(
  primaryCalendar: CalendarSystem,
  date: Date = new Date(),
  hijriOffset = 0,
): { year: number; month: number } {
  const safeUtc = getLocalTodayUtcNoon(date);
  if (primaryCalendar === "persian") {
    const p = getPersianDate(safeUtc, false);
    return { year: p.yearNumber, month: p.monthNumber };
  }
  if (primaryCalendar === "islamic") {
    const i = getIslamicDate(safeUtc, hijriOffset, false);
    return { year: i.yearNumber, month: i.monthNumber };
  }
  return { year: safeUtc.getUTCFullYear(), month: safeUtc.getUTCMonth() + 1 };
}

function getIslamicMonthStartAndLength(
  iYear: number,
  iMonth: number,
  hijriOffset: number,
): { startDate: Date; totalDays: number } {
  const safeYear = Number.isFinite(iYear)
    ? Math.max(1300, Math.min(1600, Math.trunc(iYear)))
    : 1448;
  const safeMonth = Number.isFinite(iMonth)
    ? Math.max(1, Math.min(12, Math.trunc(iMonth)))
    : 1;
  const safeOffset = Number.isFinite(hijriOffset) ? Math.trunc(hijriOffset) : 0;

  const jdApprox =
    Math.floor((11 * safeYear + 3) / 30) +
    354 * safeYear +
    30 * safeMonth -
    Math.floor((safeMonth - 1) / 2) +
    1948440 -
    385;
  const approxUnixMs = (jdApprox - 2440587.5 - safeOffset) * 86400000;
  let probe = new Date(approxUnixMs);
  if (Number.isNaN(probe.getTime())) {
    probe = getLocalTodayUtcNoon();
  }
  probe = new Date(
    Date.UTC(
      probe.getUTCFullYear(),
      probe.getUTCMonth(),
      probe.getUTCDate(),
      12,
      0,
      0,
    ),
  );

  const targetYm = safeYear * 12 + safeMonth;
  for (let iter = 0; iter < 45; iter++) {
    const info = getIslamicDate(probe, safeOffset, false);
    const curYm = info.yearNumber * 12 + info.monthNumber;
    const dNum = parseInt(info.day, 10) || 1;
    if (curYm === targetYm && dNum === 1) break;
    if (curYm < targetYm) {
      probe = new Date(probe.getTime() + Math.max(1, 30 - dNum) * 86400000);
    } else if (curYm > targetYm) {
      probe = new Date(probe.getTime() - (dNum + 1) * 86400000);
    } else {
      probe = new Date(probe.getTime() - (dNum - 1) * 86400000);
    }
  }

  let totalDays = 29;
  const check29 = new Date(probe.getTime() + 29 * 86400000);
  const info29 = getIslamicDate(check29, safeOffset, false);
  if (info29.yearNumber === safeYear && info29.monthNumber === safeMonth) {
    totalDays = 30;
  }
  return { startDate: probe, totalDays };
}

export function getCalendarMonthBounds(
  cal: CalendarSystem,
  year: number,
  month: number,
  hijriOffset: number,
): { startDate: Date; totalDays: number } {
  const safeMonth = Number.isFinite(month)
    ? Math.max(1, Math.min(12, Math.trunc(month)))
    : 1;
  if (cal === "persian") {
    const safeYear = Number.isFinite(year)
      ? Math.max(1200, Math.min(1600, Math.trunc(year)))
      : 1405;
    return {
      startDate: jalaliToGregorian(safeYear, safeMonth, 1).date,
      totalDays: getDaysInPersianMonth(safeYear, safeMonth),
    };
  }
  if (cal === "gregorian") {
    const safeYear = Number.isFinite(year)
      ? Math.max(1900, Math.min(2200, Math.trunc(year)))
      : 2026;
    return {
      startDate: new Date(Date.UTC(safeYear, safeMonth - 1, 1, 12, 0, 0)),
      totalDays: new Date(Date.UTC(safeYear, safeMonth, 0)).getUTCDate(),
    };
  }
  return getIslamicMonthStartAndLength(year, safeMonth, hijriOffset);
}

export interface CopyFormatVariant {
  id: string;
  label: string;
  value: string;
}

/**
 * Generates clipboard-ready date format variants (`/`, `-`, `.`, `DD/MM/YYYY`,
 * `MM/DD/YYYY` for Gregorian, and full localized text) honoring the active
 * numeral style.
 */
export function buildCopyFormatVariants(
  calendar: CalendarSystem,
  date: Date,
  language: AppLanguage,
  hijriOffset = 0,
  numeralStyle: NumeralStyle = "auto",
): CopyFormatVariant[] {
  const entry = getLocalizedDateEntry(
    calendar,
    date,
    language,
    hijriOffset,
    numeralStyle,
  );
  const effectiveStyle = resolveNumeralStyleForCalendar(numeralStyle, calendar);
  const fmt = (raw: string) =>
    formatDigitsWithStyle(raw, effectiveStyle, language, calendar);
  const yyyy = String(entry.year);
  const mm = String(entry.monthNumber).padStart(2, "0");
  const dd = String(entry.day).padStart(2, "0");

  const variants: CopyFormatVariant[] = [
    { id: "slash", label: "YYYY/MM/DD", value: fmt(`${yyyy}/${mm}/${dd}`) },
    { id: "dash", label: "YYYY-MM-DD", value: fmt(`${yyyy}-${mm}-${dd}`) },
    { id: "dot", label: "YYYY.MM.DD", value: fmt(`${yyyy}.${mm}.${dd}`) },
    { id: "dmy-slash", label: "DD/MM/YYYY", value: fmt(`${dd}/${mm}/${yyyy}`) },
  ];
  if (calendar === "gregorian") {
    variants.push({
      id: "mdy-slash",
      label: "MM/DD/YYYY",
      value: fmt(`${mm}/${dd}/${yyyy}`),
    });
  }
  variants.push({ id: "full", label: "Full", value: entry.fullFormatted });
  return variants;
}
