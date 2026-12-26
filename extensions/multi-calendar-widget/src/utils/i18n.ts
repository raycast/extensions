import type {
  AppLanguage,
  CalendarSystem,
  NumeralStyle,
  PrioritizedSegment,
} from "./types";

export const PERSIAN_MONTHS = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];

export const PERSIAN_MONTHS_EN = [
  "Farvardin",
  "Ordibehesht",
  "Khordad",
  "Tir",
  "Mordad",
  "Shahrivar",
  "Mehr",
  "Aban",
  "Azar",
  "Dey",
  "Bahman",
  "Esfand",
];

export const PERSIAN_MONTHS_AR = [
  "فروردين",
  "أرديبهشت",
  "خرداد",
  "تير",
  "مرداد",
  "شهريور",
  "مهر",
  "آبان",
  "آذر",
  "دي",
  "بهمن",
  "إسفند",
];

export const ISLAMIC_MONTHS = [
  "محرم",
  "صفر",
  "ربیع‌الاول",
  "ربیع‌الثانی",
  "جمادی‌الاول",
  "جمادی‌الثانی",
  "رجب",
  "شعبان",
  "رمضان",
  "شوال",
  "ذی‌القعده",
  "ذی‌الحجه",
];

export const ISLAMIC_MONTHS_EN = [
  "Muharram",
  "Safar",
  "Rabi' al-Awwal",
  "Rabi' al-Thani",
  "Jumada al-Awwal",
  "Jumada al-Thani",
  "Rajab",
  "Sha'ban",
  "Ramadan",
  "Shawwal",
  "Dhu al-Qi'dah",
  "Dhu al-Hijjah",
];

export const ISLAMIC_MONTHS_AR = [
  "محرّم",
  "صفر",
  "ربيع الأول",
  "ربيع الثاني",
  "جمادى الأولى",
  "جمادى الآخرة",
  "رجب",
  "شعبان",
  "رمضان",
  "شوّال",
  "ذو القعدة",
  "ذو الحجة",
];

export const GREGORIAN_MONTHS_FA = [
  "ژانویه",
  "فوریه",
  "مارس",
  "آوریل",
  "مه",
  "ژوئن",
  "ژوئیه",
  "اوت",
  "سپتامبر",
  "اکتبر",
  "نوامبر",
  "دسامبر",
];

export const GREGORIAN_MONTHS_AR = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

export const GREGORIAN_MONTHS_EN = [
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

export const LOCALIZED_WEEKDAYS: Record<
  AppLanguage,
  Array<{ key: string; label: string; shortLabel: string; jsDay: number }>
> = {
  fa: [
    { key: "sat", label: "شنبه", shortLabel: "ش", jsDay: 6 },
    { key: "sun", label: "یک‌شنبه", shortLabel: "ی", jsDay: 0 },
    { key: "mon", label: "دوشنبه", shortLabel: "د", jsDay: 1 },
    { key: "tue", label: "سه‌شنبه", shortLabel: "س", jsDay: 2 },
    { key: "wed", label: "چهارشنبه", shortLabel: "چ", jsDay: 3 },
    { key: "thu", label: "پنج‌شنبه", shortLabel: "پ", jsDay: 4 },
    { key: "fri", label: "جمعه", shortLabel: "ج", jsDay: 5 },
  ],
  ar: [
    { key: "sat", label: "السبت", shortLabel: "س", jsDay: 6 },
    { key: "sun", label: "الأحد", shortLabel: "أح", jsDay: 0 },
    { key: "mon", label: "الإثنين", shortLabel: "إث", jsDay: 1 },
    { key: "tue", label: "الثلاثاء", shortLabel: "ث", jsDay: 2 },
    { key: "wed", label: "الأربعاء", shortLabel: "أر", jsDay: 3 },
    { key: "thu", label: "الخميس", shortLabel: "خ", jsDay: 4 },
    { key: "fri", label: "الجمعة", shortLabel: "ج", jsDay: 5 },
  ],
  en: [
    { key: "sat", label: "Sat", shortLabel: "S", jsDay: 6 },
    { key: "sun", label: "Sun", shortLabel: "S", jsDay: 0 },
    { key: "mon", label: "Mon", shortLabel: "M", jsDay: 1 },
    { key: "tue", label: "Tue", shortLabel: "T", jsDay: 2 },
    { key: "wed", label: "Wed", shortLabel: "W", jsDay: 3 },
    { key: "thu", label: "Thu", shortLabel: "T", jsDay: 4 },
    { key: "fri", label: "Fri", shortLabel: "F", jsDay: 5 },
  ],
};

const BIDI_CONTROL_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Wraps text in Unicode Right-to-Left Isolate (RLI ... PDI). */
export function bidiIsolateRtl(text: string): string {
  return `\u2067${text}\u2069`;
}

/** Wraps text in Unicode Left-to-Right Isolate (LRI ... PDI). */
export function bidiIsolateLtr(text: string): string {
  return `\u2066${text}\u2069`;
}

/** Uses RLI/PDI isolation instead of bare RLM to avoid direction leaks. */
export function bidiRtl(text: string): string {
  return bidiIsolateRtl(text);
}

/** Strips invisible bidi formatting characters before measuring visible length. */
export function stripBidiControls(text: string): string {
  return text.replace(BIDI_CONTROL_REGEX, "");
}

function visibleLength(text: string): number {
  return stripBidiControls(text).length;
}

/**
 * Truncates text at its logical end (not visual right edge), preferring word
 * boundaries so Persian/Arabic widget text never overflows into Raycast's LTR
 * start-clipping behavior.
 */
export function truncateLogical(text: string, maxChars: number): string {
  const clean = stripBidiControls(text).trim().replace(/\s+/g, " ");
  if (maxChars <= 0) return "";
  if (clean.length <= maxChars) return clean;
  if (maxChars === 1) return "…";

  const limit = maxChars - 1;
  const candidate = clean.slice(0, limit);
  const lastSpace = candidate.lastIndexOf(" ");
  const cut =
    lastSpace >= Math.floor(limit * 0.45)
      ? candidate.slice(0, lastSpace)
      : candidate;
  const trimmed = cut.replace(/[\s·•،,\-–—/|:]+$/g, "");
  return `${trimmed || clean.slice(0, limit)}…`;
}

/**
 * Fits ordered segments into a strict visible-character budget:
 *   1. Priority 1 (required): primary calendar date (kept; logically truncated only if alone > maxChars).
 *   2. Priority 2 (optional): primary occasion / holiday / weekend note (included only if it fits completely).
 *   3. Priority 3+ (optional): secondary/tertiary calendar dates (included only if all higher non-empty segments fit).
 * Stops at the first optional segment that does not fit so lower-priority info
 * never displaces a dropped occasion.
 */
export function fitPrioritizedSegments(
  segments: PrioritizedSegment[],
  maxChars: number,
  separator = " · ",
): string {
  if (maxChars <= 0) return "";
  const cleaned = segments
    .map((segment) => ({
      text: stripBidiControls(segment.text).trim().replace(/\s+/g, " "),
      required: Boolean(segment.required),
    }))
    .filter((segment) => segment.text.length > 0);

  if (cleaned.length === 0) return "";

  const kept: string[] = [];
  let usedLength = 0;

  for (let i = 0; i < cleaned.length; i++) {
    const segment = cleaned[i];
    const sepLen = kept.length > 0 ? separator.length : 0;
    const candidateLen = usedLength + sepLen + segment.text.length;

    if (kept.length === 0 && segment.required) {
      const fitted = truncateLogical(segment.text, maxChars);
      kept.push(fitted);
      usedLength = visibleLength(fitted);
      // If even the required segment hit the budget ceiling, stop adding extras.
      if (usedLength >= maxChars || fitted !== segment.text) break;
      continue;
    }

    if (candidateLen <= maxChars) {
      kept.push(segment.text);
      usedLength = candidateLen;
    } else if (segment.required) {
      const remaining = maxChars - usedLength - sepLen;
      if (remaining >= 3) {
        const fitted = truncateLogical(segment.text, remaining);
        kept.push(fitted);
        usedLength += sepLen + visibleLength(fitted);
      }
      break;
    } else {
      // Drop this optional segment and stop so lower-priority items cannot jump ahead.
      break;
    }
  }

  return kept.join(separator);
}

export function getUiStrings(language: AppLanguage) {
  if (language === "fa") {
    return {
      today: "امروز",
      todayTitle: "تاریخ امروز",
      todaySearchPlaceholder: "برای کپی تاریخ عددی Enter بزنید...",
      openCalendar: "باز کردن تقویم ماهانه",
      openToday: "نمایش تاریخ امروز",
      copy: "کپی",
      copyFormats: "فرمت‌های کپی",
      copyAll: "کپی همه تقویم‌ها",
      copyNumeric: "کپی عددی",
      copyFull: "کپی کامل",
      copyMultiLine: "کپی چندخطی",
      quickPaste: "جایگذاری سریع",
      copied: "کپی شد!",
      configureWidget: "تنظیم چهره ویجت (۶ حالت)",
      extensionPrefs: "تنظیمات اکستنشن",
      viewAndPrefs: "نما و تنظیمات",
      viewAndPanel: "نما و پنل",
      switchToCards: "نمایش کارتی",
      switchToList: "نمایش لیستی",
      yearProgress: "پیشرفت سال",
      navigation: "جابجایی",
      goToToday: "برو به امروز",
      nextMonth: "ماه بعد",
      prevMonth: "ماه قبل",
      viewMonthly: "کارت ماهانه",
      viewQuarter: "فصل (۳ ماهه)",
      viewGrid: "جدول ۷ ستونه",
      viewSplit: "لیست با پنل جانبی",
      viewList: "فهرست روزها",
      showInfoPanel: "نمایش پنل مناسبت‌ها",
      hideInfoPanel: "بستن پنل مناسبت‌ها",
      settings: "تنظیمات",
      syncOnlineHolidays: "همگام‌سازی آنلاین تعطیلات",
      offlineHolidaysActive: "تعطیلات آفلاین فعال است",
      syncSuccess: "تعطیلات آنلاین ذخیره شد",
      syncFailed: "خطا در دریافت تعطیلات آنلاین",
      primaryCal: "تقویم اصلی",
      secondaryCal: "تقویم دوم",
      tertiaryCal: "تقویم سوم",
      daysLabel: "تعداد روز",
      holidaysLabel: "تعطیلات و مناسبت‌ها",
      seasonLabel: "فصل",
      statusLabel: "وضعیت",
      officialHoliday: "تعطیل رسمی",
      observance: "مناسبت",
      weekend: "پایان هفته",
      noHolidays: "مناسبت یا تعطیلی ثبت نشده است.",
    };
  }
  if (language === "ar") {
    return {
      today: "اليوم",
      todayTitle: "تاريخ اليوم",
      todaySearchPlaceholder: "اضغط Enter لنسخ التاريخ الرقمي...",
      openCalendar: "فتح التقويم الشهري",
      openToday: "عرض تاريخ اليوم",
      copy: "نسخ",
      copyFormats: "تنسيقات النسخ",
      copyAll: "نسخ جميع التواريخ",
      copyNumeric: "نسخ رقمي",
      copyFull: "نسخ كامل",
      copyMultiLine: "نسخ متعدد الأسطر",
      quickPaste: "لصق سريع",
      copied: "تم النسخ!",
      configureWidget: "تخصيص الأداة (6 أنماط)",
      extensionPrefs: "تفضيلات الإضافة",
      viewAndPrefs: "العرض والتفضيلات",
      viewAndPanel: "العرض واللوحة",
      switchToCards: "عرض البطاقات",
      switchToList: "عرض القائمة",
      yearProgress: "تقدم السنة",
      navigation: "التنقل",
      goToToday: "الانتقال إلى اليوم",
      nextMonth: "الشهر التالي",
      prevMonth: "الشهر السابق",
      viewMonthly: "بطاقة شهرية",
      viewQuarter: "ربع سنوي (3 أشهر)",
      viewGrid: "شبكة 7 أعمدة",
      viewSplit: "قائمة مع لوحة جانبية",
      viewList: "قائمة الأيام",
      showInfoPanel: "إظهار لوحة المناسبات",
      hideInfoPanel: "إخفاء لوحة المناسبات",
      settings: "الإعدادات",
      syncOnlineHolidays: "مزامنة العطلات عبر الإنترنت",
      offlineHolidaysActive: "العطلات المحلية نشطة",
      syncSuccess: "تم تحديث العطلات",
      syncFailed: "تعذرت المزامنة",
      primaryCal: "التقويم الأساسي",
      secondaryCal: "التقويم الثانوي",
      tertiaryCal: "التقويم الثالث",
      daysLabel: "عدد الأيام",
      holidaysLabel: "العطلات والمناسبات",
      seasonLabel: "الموسم",
      statusLabel: "الحالة",
      officialHoliday: "عطلة رسمية",
      observance: "مناسبة",
      weekend: "نهاية الأسبوع",
      noHolidays: "لا توجد عطلات مسجلة.",
    };
  }
  return {
    today: "Today",
    todayTitle: "Show Today's Date",
    todaySearchPlaceholder: "Press Enter to copy numeric date...",
    openCalendar: "Open Monthly Calendar",
    openToday: "Show Today's Date",
    copy: "Copy",
    copyFormats: "Copy Formats",
    copyAll: "Copy All Calendars",
    copyNumeric: "Copy Numeric",
    copyFull: "Copy Full",
    copyMultiLine: "Copy Multi-Line",
    quickPaste: "Quick Paste",
    copied: "Copied!",
    configureWidget: "Configure Widget Face (6 Faces)",
    extensionPrefs: "Extension Preferences",
    viewAndPrefs: "View & Preferences",
    viewAndPanel: "View & Panel",
    switchToCards: "Switch to Cards View",
    switchToList: "Switch to List View",
    yearProgress: "Year Progress",
    navigation: "Navigation",
    goToToday: "Go to Today",
    nextMonth: "Next Month",
    prevMonth: "Previous Month",
    viewMonthly: "Monthly Card",
    viewQuarter: "Quarter / 3-Month",
    viewGrid: "7-Column Grid",
    viewSplit: "Split-Pane Day List",
    viewList: "Day List",
    showInfoPanel: "Show Occasions Panel",
    hideInfoPanel: "Hide Occasions Panel",
    settings: "Settings",
    syncOnlineHolidays: "Sync Holidays Online",
    offlineHolidaysActive: "Offline Holidays Active",
    syncSuccess: "Holidays Synced",
    syncFailed: "Holiday Sync Failed",
    primaryCal: "Primary Calendar",
    secondaryCal: "Secondary",
    tertiaryCal: "Tertiary",
    daysLabel: "Days",
    holidaysLabel: "Holidays & Observances",
    seasonLabel: "Season",
    statusLabel: "Status",
    officialHoliday: "Holiday",
    observance: "Observance",
    weekend: "Weekend",
    noHolidays: "No holidays or observances listed.",
  };
}

export function getCalendarLabel(
  cal: CalendarSystem,
  language: AppLanguage,
): string {
  const map: Record<CalendarSystem, Record<AppLanguage, string>> = {
    persian: {
      fa: "هجری شمسی",
      ar: "الهجري الشمسي",
      en: "Persian (Solar Hijri)",
    },
    islamic: {
      fa: "هجری قمری",
      ar: "الهجري القمري",
      en: "Islamic (Lunar Hijri)",
    },
    gregorian: { fa: "میلادی", ar: "الميلادي", en: "Gregorian" },
  };
  return map[cal][language];
}

export function getMonthNameForCalendar(
  cal: CalendarSystem,
  monthNum: number,
  language: AppLanguage,
): string {
  const idx = Math.max(0, Math.min(11, monthNum - 1));
  if (cal === "persian") {
    return language === "en"
      ? PERSIAN_MONTHS_EN[idx]
      : language === "ar"
        ? PERSIAN_MONTHS_AR[idx]
        : PERSIAN_MONTHS[idx];
  }
  if (cal === "islamic") {
    return language === "en"
      ? ISLAMIC_MONTHS_EN[idx]
      : language === "ar"
        ? ISLAMIC_MONTHS_AR[idx]
        : ISLAMIC_MONTHS[idx];
  }
  return language === "fa"
    ? GREGORIAN_MONTHS_FA[idx]
    : language === "ar"
      ? GREGORIAN_MONTHS_AR[idx]
      : GREGORIAN_MONTHS_EN[idx];
}

export function getWeekdayNameForJsDay(
  jsDay: number,
  language: AppLanguage,
): string {
  if (language === "en") {
    return (
      [
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
      ][jsDay] || "Monday"
    );
  }
  return (
    LOCALIZED_WEEKDAYS[language].find((w) => w.jsDay === jsDay)?.label || ""
  );
}

export function toPersianDigits(input: string | number): string {
  const digits = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
  return String(input).replace(/[0-9]/g, (d) => digits[parseInt(d, 10)]);
}

export function toArabicDigits(input: string | number): string {
  const digits = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
  return String(input).replace(/[0-9]/g, (d) => digits[parseInt(d, 10)]);
}

export function toEnglishDigits(input: string): string {
  return String(input)
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
}

export function formatDigitsForLanguage(
  input: string | number,
  language: AppLanguage,
): string {
  if (language === "fa") return toPersianDigits(input);
  if (language === "ar") return toArabicDigits(input);
  return String(input);
}

/**
 * Resolves `calendar` numeral mode to the native script for each calendar:
 * Persian -> Persian digits (۰-۹), Islamic -> Eastern Arabic digits (٠-٩),
 * Gregorian -> Latin digits (0-9).
 */
export function resolveNumeralStyleForCalendar(
  numeralStyle: NumeralStyle,
  calendar?: CalendarSystem,
): Exclude<NumeralStyle, "calendar"> {
  if (numeralStyle !== "calendar") return numeralStyle;
  if (calendar === "persian") return "persian";
  if (calendar === "islamic") return "arabic";
  if (calendar === "gregorian") return "latin";
  return "auto";
}

export function formatDigitsWithStyle(
  input: string | number,
  numeralStyle: NumeralStyle,
  language: AppLanguage,
  calendar?: CalendarSystem,
): string {
  const effective = resolveNumeralStyleForCalendar(numeralStyle, calendar);
  if (effective === "persian") return toPersianDigits(input);
  if (effective === "arabic") return toArabicDigits(input);
  if (effective === "latin") return String(input);
  return formatDigitsForLanguage(input, language);
}
