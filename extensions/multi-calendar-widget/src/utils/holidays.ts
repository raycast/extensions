import iranHolidayData from "./iran-holidays.json";
import { getIslamicDate, getLocalTodayUtcNoon, getPersianDate } from "./calendars";
import type { CountryCode, HolidayEvent, WeekendPreset } from "./types";

export const SUPPORTED_COUNTRIES: Array<{
  code: CountryCode;
  name: string;
  englishName: string;
  arabicName: string;
  defaultWeekend: WeekendPreset;
  supportsNager: boolean;
}> = [
  {
    code: "IR",
    name: "ایران",
    englishName: "Iran",
    arabicName: "إيران",
    defaultWeekend: "fri",
    supportsNager: false,
  },
  {
    code: "SA",
    name: "عربستان سعودی",
    englishName: "Saudi Arabia",
    arabicName: "السعودية",
    defaultWeekend: "fri-sat",
    supportsNager: false,
  },
  {
    code: "EG",
    name: "مصر",
    englishName: "Egypt",
    arabicName: "مصر",
    defaultWeekend: "fri-sat",
    supportsNager: true,
  },
  {
    code: "IQ",
    name: "عراق",
    englishName: "Iraq",
    arabicName: "العراق",
    defaultWeekend: "fri-sat",
    supportsNager: true,
  },
  {
    code: "JO",
    name: "اردن",
    englishName: "Jordan",
    arabicName: "الأردن",
    defaultWeekend: "fri-sat",
    supportsNager: false,
  },
  {
    code: "AE",
    name: "امارات",
    englishName: "UAE",
    arabicName: "الإمارات",
    defaultWeekend: "sat-sun",
    supportsNager: false,
  },
  {
    code: "QA",
    name: "قطر",
    englishName: "Qatar",
    arabicName: "قطر",
    defaultWeekend: "fri-sat",
    supportsNager: false,
  },
  {
    code: "KW",
    name: "کویت",
    englishName: "Kuwait",
    arabicName: "الكويت",
    defaultWeekend: "fri-sat",
    supportsNager: false,
  },
  {
    code: "US",
    name: "آمریکا",
    englishName: "United States",
    arabicName: "الولايات المتحدة",
    defaultWeekend: "sat-sun",
    supportsNager: true,
  },
  {
    code: "GB",
    name: "بریتانیا",
    englishName: "United Kingdom",
    arabicName: "المملكة المتحدة",
    defaultWeekend: "sat-sun",
    supportsNager: true,
  },
  {
    code: "NONE",
    name: "بدون تعطیلات",
    englishName: "None",
    arabicName: "بدون عطلات",
    defaultWeekend: "fri",
    supportsNager: false,
  },
];

export const IRAN_SOLAR_HOLIDAYS: Record<string, HolidayEvent[]> = {
  "1-1": [{ title: "جشن نوروز", isHoliday: true, country: "IR", calendar: "persian" }],
  "1-2": [
    {
      title: "عید نوروز (روز دوم)",
      isHoliday: true,
      country: "IR",
      calendar: "persian",
    },
  ],
  "1-3": [
    {
      title: "عید نوروز (روز سوم)",
      isHoliday: true,
      country: "IR",
      calendar: "persian",
    },
  ],
  "1-4": [
    {
      title: "عید نوروز (روز چهارم)",
      isHoliday: true,
      country: "IR",
      calendar: "persian",
    },
  ],
  "1-12": [
    {
      title: "روز جمهوری اسلامی",
      isHoliday: true,
      country: "IR",
      calendar: "persian",
    },
  ],
  "1-13": [
    {
      title: "روز طبیعت (سیزده‌بدر)",
      isHoliday: true,
      country: "IR",
      calendar: "persian",
    },
  ],
  "2-28": [
    {
      title: "بزرگداشت خیام",
      isHoliday: false,
      country: "IR",
      calendar: "persian",
    },
  ],
  "3-14": [
    {
      title: "رحلت امام خمینی",
      isHoliday: true,
      country: "IR",
      calendar: "persian",
    },
  ],
  "3-15": [
    {
      title: "قیام ۱۵ خرداد",
      isHoliday: true,
      country: "IR",
      calendar: "persian",
    },
  ],
  "7-7": [
    {
      title: "روز کوروش بزرگ",
      isHoliday: false,
      country: "IR",
      calendar: "persian",
    },
  ],
  "7-20": [
    {
      title: "بزرگداشت حافظ",
      isHoliday: false,
      country: "IR",
      calendar: "persian",
    },
  ],
  "9-30": [{ title: "شب یلدا", isHoliday: false, country: "IR", calendar: "persian" }],
  "11-22": [
    {
      title: "پیروزی انقلاب اسلامی",
      isHoliday: true,
      country: "IR",
      calendar: "persian",
    },
  ],
  "12-29": [
    {
      title: "ملی شدن صنعت نفت",
      isHoliday: true,
      country: "IR",
      calendar: "persian",
    },
  ],
};

export const ISLAMIC_HOLIDAYS: Record<string, HolidayEvent[]> = {
  "1-1": [
    {
      title: "رأس السنة الهجرية",
      isHoliday: true,
      country: "EG",
      calendar: "islamic",
    },
    {
      title: "رأس السنة الهجرية",
      isHoliday: true,
      country: "IQ",
      calendar: "islamic",
    },
    {
      title: "رأس السنة الهجرية",
      isHoliday: true,
      country: "JO",
      calendar: "islamic",
    },
    {
      title: "رأس السنة الهجرية",
      isHoliday: true,
      country: "AE",
      calendar: "islamic",
    },
    {
      title: "رأس السنة الهجرية",
      isHoliday: true,
      country: "KW",
      calendar: "islamic",
    },
  ],
  "1-9": [
    {
      title: "تاسوعای حسینی",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "1-10": [
    {
      title: "عاشورای حسینی",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
    {
      title: "يوم عاشوراء",
      isHoliday: true,
      country: "IQ",
      calendar: "islamic",
    },
    {
      title: "يوم عاشوراء",
      isHoliday: false,
      country: "SA",
      calendar: "islamic",
    },
  ],
  "2-20": [
    {
      title: "اربعین حسینی",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
    {
      title: "زيارة الأربعين",
      isHoliday: true,
      country: "IQ",
      calendar: "islamic",
    },
  ],
  "2-28": [
    {
      title: "رحلت پیامبر اکرم و امام حسن",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "2-29": [
    {
      title: "شهادت امام رضا (ع)",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "3-8": [
    {
      title: "شهادت امام حسن عسکری",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "3-12": [
    {
      title: "المولد النبوي الشريف",
      isHoliday: true,
      country: "EG",
      calendar: "islamic",
    },
    {
      title: "المولد النبوي الشريف",
      isHoliday: true,
      country: "IQ",
      calendar: "islamic",
    },
    {
      title: "المولد النبوي الشريف",
      isHoliday: true,
      country: "JO",
      calendar: "islamic",
    },
    {
      title: "المولد النبوي الشريف",
      isHoliday: true,
      country: "AE",
      calendar: "islamic",
    },
    {
      title: "المولد النبوي الشريف",
      isHoliday: true,
      country: "KW",
      calendar: "islamic",
    },
    {
      title: "المولد النبوي الشريف",
      isHoliday: false,
      country: "SA",
      calendar: "islamic",
    },
  ],
  "3-17": [
    {
      title: "میلاد پیامبر اکرم و امام صادق",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "6-3": [
    {
      title: "شهادت حضرت فاطمه زهرا",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "7-13": [
    {
      title: "ولادت امام علی / روز پدر",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "7-27": [
    {
      title: "مبعث حضرت رسول اکرم",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
    {
      title: "الإسراء والمعراج",
      isHoliday: true,
      country: "JO",
      calendar: "islamic",
    },
    {
      title: "الإسراء والمعراج",
      isHoliday: true,
      country: "KW",
      calendar: "islamic",
    },
  ],
  "8-15": [
    {
      title: "ولادت حضرت مهدی (نیمه شعبان)",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "9-21": [
    {
      title: "شهادت حضرت علی (ع)",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "10-1": [
    {
      title: "عید سعید فطر",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
    {
      title: "عيد الفطر المبارك",
      isHoliday: true,
      country: "SA",
      calendar: "islamic",
    },
    {
      title: "عيد الفطر المبارك",
      isHoliday: true,
      country: "EG",
      calendar: "islamic",
    },
    {
      title: "عيد الفطر المبارك",
      isHoliday: true,
      country: "IQ",
      calendar: "islamic",
    },
    {
      title: "عيد الفطر المبارك",
      isHoliday: true,
      country: "JO",
      calendar: "islamic",
    },
    {
      title: "عيد الفطر المبارك",
      isHoliday: true,
      country: "AE",
      calendar: "islamic",
    },
    {
      title: "عيد الفطر المبارك",
      isHoliday: true,
      country: "QA",
      calendar: "islamic",
    },
    {
      title: "عيد الفطر المبارك",
      isHoliday: true,
      country: "KW",
      calendar: "islamic",
    },
  ],
  "10-2": [
    {
      title: "تعطیلات عید فطر",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
    {
      title: "إجازة عيد الفطر",
      isHoliday: true,
      country: "SA",
      calendar: "islamic",
    },
    {
      title: "إجازة عيد الفطر",
      isHoliday: true,
      country: "EG",
      calendar: "islamic",
    },
    {
      title: "إجازة عيد الفطر",
      isHoliday: true,
      country: "IQ",
      calendar: "islamic",
    },
    {
      title: "إجازة عيد الفطر",
      isHoliday: true,
      country: "JO",
      calendar: "islamic",
    },
    {
      title: "إجازة عيد الفطر",
      isHoliday: true,
      country: "AE",
      calendar: "islamic",
    },
    {
      title: "إجازة عيد الفطر",
      isHoliday: true,
      country: "QA",
      calendar: "islamic",
    },
    {
      title: "إجازة عيد الفطر",
      isHoliday: true,
      country: "KW",
      calendar: "islamic",
    },
  ],
  "10-25": [
    {
      title: "شهادت امام جعفر صادق",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
  ],
  "12-9": [
    { title: "يوم عرفة", isHoliday: true, country: "SA", calendar: "islamic" },
    {
      title: "وقفة عرفات",
      isHoliday: true,
      country: "EG",
      calendar: "islamic",
    },
    { title: "يوم عرفة", isHoliday: true, country: "JO", calendar: "islamic" },
    { title: "يوم عرفة", isHoliday: true, country: "AE", calendar: "islamic" },
    { title: "يوم عرفة", isHoliday: true, country: "QA", calendar: "islamic" },
    { title: "يوم عرفة", isHoliday: true, country: "KW", calendar: "islamic" },
  ],
  "12-10": [
    {
      title: "عید سعید قربان",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
    {
      title: "عيد الأضحى المبارك",
      isHoliday: true,
      country: "SA",
      calendar: "islamic",
    },
    {
      title: "عيد الأضحى المبارك",
      isHoliday: true,
      country: "EG",
      calendar: "islamic",
    },
    {
      title: "عيد الأضحى المبارك",
      isHoliday: true,
      country: "IQ",
      calendar: "islamic",
    },
    {
      title: "عيد الأضحى المبارك",
      isHoliday: true,
      country: "JO",
      calendar: "islamic",
    },
    {
      title: "عيد الأضحى المبارك",
      isHoliday: true,
      country: "AE",
      calendar: "islamic",
    },
    {
      title: "عيد الأضحى المبارك",
      isHoliday: true,
      country: "QA",
      calendar: "islamic",
    },
    {
      title: "عيد الأضحى المبارك",
      isHoliday: true,
      country: "KW",
      calendar: "islamic",
    },
  ],
  "12-18": [
    {
      title: "عید سعید غدیر خم",
      isHoliday: true,
      country: "IR",
      calendar: "islamic",
    },
    {
      title: "عيد الغدير",
      isHoliday: true,
      country: "IQ",
      calendar: "islamic",
    },
  ],
};

export const GREGORIAN_HOLIDAYS: Record<string, HolidayEvent[]> = {
  "1-1": [
    {
      title: "New Year's Day",
      isHoliday: true,
      country: "US",
      calendar: "gregorian",
    },
    {
      title: "New Year's Day",
      isHoliday: true,
      country: "GB",
      calendar: "gregorian",
    },
    {
      title: "رأس السنة الميلادية",
      isHoliday: true,
      country: "EG",
      calendar: "gregorian",
    },
    {
      title: "رأس السنة الميلادية",
      isHoliday: true,
      country: "IQ",
      calendar: "gregorian",
    },
    {
      title: "رأس السنة الميلادية",
      isHoliday: true,
      country: "JO",
      calendar: "gregorian",
    },
    {
      title: "رأس السنة الميلادية",
      isHoliday: true,
      country: "AE",
      calendar: "gregorian",
    },
    {
      title: "رأس السنة الميلادية",
      isHoliday: true,
      country: "KW",
      calendar: "gregorian",
    },
  ],
  "1-6": [
    {
      title: "عيد الجيش العراقي",
      isHoliday: true,
      country: "IQ",
      calendar: "gregorian",
    },
  ],
  "1-7": [
    {
      title: "عيد الميلاد المجيد",
      isHoliday: true,
      country: "EG",
      calendar: "gregorian",
    },
  ],
  "1-25": [
    {
      title: "عيد الشرطة وثورة ٢٥ يناير",
      isHoliday: true,
      country: "EG",
      calendar: "gregorian",
    },
  ],
  "2-22": [
    {
      title: "يوم التأسيس السعودي",
      isHoliday: true,
      country: "SA",
      calendar: "gregorian",
    },
  ],
  "2-25": [
    {
      title: "العيد الوطني الكويتي",
      isHoliday: true,
      country: "KW",
      calendar: "gregorian",
    },
  ],
  "2-26": [
    {
      title: "يوم التحرير الكويتي",
      isHoliday: true,
      country: "KW",
      calendar: "gregorian",
    },
  ],
  "3-21": [
    {
      title: "عيد نوروز",
      isHoliday: true,
      country: "IQ",
      calendar: "gregorian",
    },
  ],
  "4-25": [
    {
      title: "عيد تحرير سيناء",
      isHoliday: true,
      country: "EG",
      calendar: "gregorian",
    },
  ],
  "5-1": [
    {
      title: "عيد العمال",
      isHoliday: true,
      country: "EG",
      calendar: "gregorian",
    },
    {
      title: "عيد العمال",
      isHoliday: true,
      country: "IQ",
      calendar: "gregorian",
    },
    {
      title: "عيد العمال",
      isHoliday: true,
      country: "JO",
      calendar: "gregorian",
    },
  ],
  "5-25": [
    {
      title: "عيد استقلال الأردن",
      isHoliday: true,
      country: "JO",
      calendar: "gregorian",
    },
  ],
  "6-30": [
    {
      title: "ثورة ٣٠ يونيو",
      isHoliday: true,
      country: "EG",
      calendar: "gregorian",
    },
  ],
  "7-4": [
    {
      title: "Independence Day",
      isHoliday: true,
      country: "US",
      calendar: "gregorian",
    },
  ],
  "7-14": [
    {
      title: "عيد الجمهورية العراقية",
      isHoliday: true,
      country: "IQ",
      calendar: "gregorian",
    },
  ],
  "7-23": [
    {
      title: "عيد ثورة ٢٣ يوليو",
      isHoliday: true,
      country: "EG",
      calendar: "gregorian",
    },
  ],
  "9-23": [
    {
      title: "اليوم الوطني السعودي",
      isHoliday: true,
      country: "SA",
      calendar: "gregorian",
    },
  ],
  "10-3": [
    {
      title: "اليوم الوطني العراقي",
      isHoliday: true,
      country: "IQ",
      calendar: "gregorian",
    },
  ],
  "10-6": [
    {
      title: "عيد القوات المسلحة",
      isHoliday: true,
      country: "EG",
      calendar: "gregorian",
    },
  ],
  "11-11": [
    {
      title: "Veterans Day",
      isHoliday: true,
      country: "US",
      calendar: "gregorian",
    },
  ],
  "12-2": [
    {
      title: "عيد الاتحاد الوطني",
      isHoliday: true,
      country: "AE",
      calendar: "gregorian",
    },
  ],
  "12-3": [
    {
      title: "يوم الشهيد",
      isHoliday: true,
      country: "AE",
      calendar: "gregorian",
    },
  ],
  "12-10": [
    {
      title: "يوم النصر العراقي",
      isHoliday: true,
      country: "IQ",
      calendar: "gregorian",
    },
  ],
  "12-18": [
    {
      title: "اليوم الوطني لدولة قطر",
      isHoliday: true,
      country: "QA",
      calendar: "gregorian",
    },
  ],
  "12-25": [
    {
      title: "Christmas Day",
      isHoliday: true,
      country: "US",
      calendar: "gregorian",
    },
    {
      title: "Christmas Day",
      isHoliday: true,
      country: "GB",
      calendar: "gregorian",
    },
    {
      title: "عيد الميلاد المجيد",
      isHoliday: true,
      country: "JO",
      calendar: "gregorian",
    },
    {
      title: "عيد الميلاد المجيد",
      isHoliday: true,
      country: "IQ",
      calendar: "gregorian",
    },
  ],
  "12-26": [
    {
      title: "Boxing Day",
      isHoliday: true,
      country: "GB",
      calendar: "gregorian",
    },
  ],
  "12-31": [
    {
      title: "New Year's Eve",
      isHoliday: false,
      country: "US",
      calendar: "gregorian",
    },
  ],
};

const iranAnnualYears: Readonly<
  Record<
    string,
    {
      holidaysComplete: boolean;
      events: {
        date: string;
        title: string;
        isHoliday: boolean;
        isLunar: boolean;
      }[];
    }
  >
> = iranHolidayData.years;

const iranAnnualEvents = new Map<string, HolidayEvent[]>();
for (const year of Object.values(iranAnnualYears)) {
  for (const event of year.events) {
    const records = iranAnnualEvents.get(event.date) ?? [];
    records.push({
      title: event.title,
      isHoliday: event.isHoliday,
      country: "IR",
      calendar: event.isLunar ? "islamic" : "persian",
    });
    iranAnnualEvents.set(event.date, records);
  }
}

function persianDateKey(date: ReturnType<typeof getPersianDate>): string {
  return `${date.yearNumber}-${String(date.monthNumber).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
}

function sameIranianEvent(first: string, second: string): boolean {
  const normalize = (title: string) =>
    title
      .replace(/[\u200c\s]/g, "")
      .replace(/جشن|حضرت/g, "")
      .replace(/ي/g, "ی")
      .replace(/ك/g, "ک");
  const a = normalize(first);
  const b = normalize(second);
  return a === b || (Math.min(a.length, b.length) >= 5 && (a.includes(b) || b.includes(a)));
}

const syncedHolidayYearsCache = new WeakMap<Record<string, HolidayEvent[]>, Set<number>>();

function getSyncedHolidayYears(map: Record<string, HolidayEvent[]>): Set<number> {
  const cached = syncedHolidayYearsCache.get(map);
  if (cached) return cached;
  const years = new Set<number>();
  for (const [key, events] of Object.entries(map)) {
    if (!Array.isArray(events) || events.length === 0) continue;
    const match = /^(\d{4})-/.exec(key);
    if (match) years.add(Number(match[1]));
  }
  syncedHolidayYearsCache.set(map, years);
  return years;
}

export function getHolidaysForMultiDate(
  date: Date,
  country: CountryCode,
  hijriOffset = 0,
  extraGregorianMap: Record<string, HolidayEvent[]> = {},
): HolidayEvent[] {
  if (country === "NONE") return [];
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : getLocalTodayUtcNoon();
  const safeOffset = Number.isFinite(hijriOffset) ? Math.trunc(hijriOffset) : 0;
  const safeExtra = extraGregorianMap && typeof extraGregorianMap === "object" ? extraGregorianMap : {};

  const p = getPersianDate(safeDate, false);
  const i = getIslamicDate(safeDate, safeOffset, false);
  const gMonth = safeDate.getUTCMonth() + 1;
  const gDay = safeDate.getUTCDate();
  const gYear = safeDate.getUTCFullYear();
  const hasSyncedYear = getSyncedHolidayYears(safeExtra).has(gYear);

  const builtInEvents: HolidayEvent[] = [];
  const pKey = `${p.monthNumber}-${parseInt(p.day, 10) || 1}`;
  const iKey = `${i.monthNumber}-${parseInt(i.day, 10) || 1}`;
  if (country === "IR") {
    const shifted = safeOffset === 0 ? p : getPersianDate(new Date(safeDate.getTime() + safeOffset * 86400000), false);
    const solarAnnual = iranAnnualEvents.get(persianDateKey(p)) ?? [];
    const lunarAnnual = iranAnnualEvents.get(persianDateKey(shifted)) ?? [];
    builtInEvents.push(...solarAnnual.filter((event) => event.calendar !== "islamic"));
    builtInEvents.push(...lunarAnnual.filter((event) => event.calendar === "islamic"));

    const solarFallback = IRAN_SOLAR_HOLIDAYS[pKey] ?? [];
    const lunarFallback = (ISLAMIC_HOLIDAYS[iKey] ?? []).filter((event) => event.country === "IR");
    const addFallback = (fallback: HolidayEvent[], officialYear: boolean) => {
      for (const event of fallback) {
        if (officialYear && event.isHoliday) continue;
        if (!builtInEvents.some((existing) => sameIranianEvent(existing.title, event.title))) builtInEvents.push(event);
      }
    };
    addFallback(solarFallback, Boolean(iranAnnualYears[String(p.yearNumber)]?.holidaysComplete));
    addFallback(lunarFallback, Boolean(iranAnnualYears[String(shifted.yearNumber)]?.holidaysComplete));
  } else {
    if (IRAN_SOLAR_HOLIDAYS[pKey]) builtInEvents.push(...IRAN_SOLAR_HOLIDAYS[pKey]);
    if (ISLAMIC_HOLIDAYS[iKey]) builtInEvents.push(...ISLAMIC_HOLIDAYS[iKey]);
  }
  const gKey = `${gMonth}-${gDay}`;
  if (GREGORIAN_HOLIDAYS[gKey]) builtInEvents.push(...GREGORIAN_HOLIDAYS[gKey]);

  const events: HolidayEvent[] = hasSyncedYear ? builtInEvents.filter((event) => !event.isHoliday) : builtInEvents;

  const isoKey = `${gYear}-${String(gMonth).padStart(2, "0")}-${String(gDay).padStart(2, "0")}`;
  const extraForDay = safeExtra[isoKey];
  if (Array.isArray(extraForDay)) events.push(...extraForDay);

  const filtered = events.filter((e) => e && e.country === country);
  const seen = new Set<string>();
  return filtered.filter((e) => {
    const k = `${e.title}-${e.isHoliday}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
