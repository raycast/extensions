import type { CalendarDate } from "../src/lib/time.ts";
import { addDays, dateKey, weekdayOf } from "../src/lib/time.ts";

export interface Holiday {
  date: string; // YYYY-MM-DD, market-local
  name: string;
}

export interface EarlyClose {
  date: string; // YYYY-MM-DD, market-local
  close: string; // HH:MM, market-local
  name: string;
}

export interface HolidayCalendar {
  holidays: (year: number) => Holiday[];
  earlyCloses?: (year: number) => EarlyClose[];
  /**
   * Years whose closures are fully known. "all" means every closure follows a fixed rule.
   * Markets with lunar-calendar holidays need dates entered each year; for other years only
   * their fixed-date holidays are known, and the UI says so.
   */
  completeYears: "all" | number[];
}

// ---------- date rules ----------

const d = (year: number, month: number, day: number): CalendarDate => ({ year, month, day });

/** Gregorian Easter Sunday (Anonymous Gregorian algorithm). */
export function easterSunday(year: number): CalendarDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const dd = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - dd - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return d(year, month, day);
}

/** The nth given weekday of a month; n = -1 for the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): CalendarDate {
  if (n > 0) {
    const first = d(year, month, 1);
    const shift = (weekday - weekdayOf(first) + 7) % 7;
    return addDays(first, shift + (n - 1) * 7);
  }
  const last = addDays(d(year, month + 1, 1), -1);
  const shift = (weekdayOf(last) - weekday + 7) % 7;
  return addDays(last, -shift);
}

/** US federal style: Saturday moves to Friday, Sunday to Monday. */
function nearestWeekday(date: CalendarDate): CalendarDate {
  const wd = weekdayOf(date);
  if (wd === 6) return addDays(date, -1);
  if (wd === 0) return addDays(date, 1);
  return date;
}

/** Weekend moves forward to the next Monday. */
function nextMonday(date: CalendarDate): CalendarDate {
  const wd = weekdayOf(date);
  if (wd === 6) return addDays(date, 2);
  if (wd === 0) return addDays(date, 1);
  return date;
}

/** Christmas and Boxing Day with Commonwealth substitution rules. */
function christmasBoxing(year: number, boxingName = "Boxing Day"): Holiday[] {
  const christmas = d(year, 12, 25);
  const wd = weekdayOf(christmas);
  let xmas = christmas;
  let boxing = d(year, 12, 26);
  if (wd === 5) boxing = d(year, 12, 28); // Fri: Boxing Day (Sat) moves to Mon
  if (wd === 6) {
    xmas = d(year, 12, 27);
    boxing = d(year, 12, 28);
  }
  if (wd === 0) {
    xmas = d(year, 12, 27);
    boxing = d(year, 12, 26);
  }
  return [h(xmas, "Christmas Day"), h(boxing, boxingName)];
}

function h(date: CalendarDate, name: string): Holiday {
  return { date: dateKey(date), name };
}

function isWeekday(date: CalendarDate): boolean {
  const wd = weekdayOf(date);
  return wd !== 0 && wd !== 6;
}

// ---------- calendars ----------

const US: HolidayCalendar = {
  completeYears: "all",
  holidays(year) {
    const list: Holiday[] = [];
    const newYear = d(year, 1, 1);
    if (weekdayOf(newYear) === 0) list.push(h(d(year, 1, 2), "New Year's Day"));
    else if (weekdayOf(newYear) !== 6) list.push(h(newYear, "New Year's Day"));
    list.push(
      h(nthWeekday(year, 1, 1, 3), "Martin Luther King Jr. Day"),
      h(nthWeekday(year, 2, 1, 3), "Washington's Birthday"),
      h(addDays(easterSunday(year), -2), "Good Friday"),
      h(nthWeekday(year, 5, 1, -1), "Memorial Day"),
      h(nearestWeekday(d(year, 6, 19)), "Juneteenth"),
      h(nearestWeekday(d(year, 7, 4)), "Independence Day"),
      h(nthWeekday(year, 9, 1, 1), "Labor Day"),
      h(nthWeekday(year, 11, 4, 4), "Thanksgiving Day"),
      h(nearestWeekday(d(year, 12, 25)), "Christmas Day"),
    );
    return list;
  },
  earlyCloses(year) {
    const list: EarlyClose[] = [];
    const july3 = d(year, 7, 3);
    if ([1, 2, 3, 4].includes(weekdayOf(july3))) {
      list.push({ date: dateKey(july3), close: "13:00", name: "Independence Day Eve" });
    }
    list.push({
      date: dateKey(addDays(nthWeekday(year, 11, 4, 4), 1)),
      close: "13:00",
      name: "Day after Thanksgiving",
    });
    const xmasEve = d(year, 12, 24);
    if ([1, 2, 3, 4].includes(weekdayOf(xmasEve))) {
      list.push({ date: dateKey(xmasEve), close: "13:00", name: "Christmas Eve" });
    }
    return list;
  },
};

const UK: HolidayCalendar = {
  completeYears: "all",
  holidays(year) {
    const easter = easterSunday(year);
    return [
      h(nextMonday(d(year, 1, 1)), "New Year's Day"),
      h(addDays(easter, -2), "Good Friday"),
      h(addDays(easter, 1), "Easter Monday"),
      h(nthWeekday(year, 5, 1, 1), "Early May Bank Holiday"),
      h(nthWeekday(year, 5, 1, -1), "Spring Bank Holiday"),
      h(nthWeekday(year, 8, 1, -1), "Summer Bank Holiday"),
      ...christmasBoxing(year),
    ];
  },
  earlyCloses(year) {
    return [d(year, 12, 24), d(year, 12, 31)]
      .filter(isWeekday)
      .map((date) => ({
        date: dateKey(date),
        close: "12:30",
        name: date.day === 24 ? "Christmas Eve" : "New Year's Eve",
      }));
  },
};

const XETRA: HolidayCalendar = {
  completeYears: "all",
  holidays(year) {
    const easter = easterSunday(year);
    return [
      h(d(year, 1, 1), "New Year's Day"),
      h(addDays(easter, -2), "Good Friday"),
      h(addDays(easter, 1), "Easter Monday"),
      h(d(year, 5, 1), "Labour Day"),
      h(d(year, 12, 24), "Christmas Eve"),
      h(d(year, 12, 25), "Christmas Day"),
      h(d(year, 12, 26), "Boxing Day"),
      h(d(year, 12, 31), "New Year's Eve"),
    ];
  },
};

const EURONEXT: HolidayCalendar = {
  completeYears: "all",
  holidays(year) {
    const easter = easterSunday(year);
    return [
      h(d(year, 1, 1), "New Year's Day"),
      h(addDays(easter, -2), "Good Friday"),
      h(addDays(easter, 1), "Easter Monday"),
      h(d(year, 5, 1), "Labour Day"),
      h(d(year, 12, 25), "Christmas Day"),
      h(d(year, 12, 26), "Boxing Day"),
    ];
  },
  earlyCloses(year) {
    return [d(year, 12, 24), d(year, 12, 31)]
      .filter(isWeekday)
      .map((date) => ({
        date: dateKey(date),
        close: "14:05",
        name: date.day === 24 ? "Christmas Eve" : "New Year's Eve",
      }));
  },
};

const SIX: HolidayCalendar = {
  completeYears: "all",
  holidays(year) {
    const easter = easterSunday(year);
    return [
      h(d(year, 1, 1), "New Year's Day"),
      h(d(year, 1, 2), "Berchtoldstag"),
      h(addDays(easter, -2), "Good Friday"),
      h(addDays(easter, 1), "Easter Monday"),
      h(d(year, 5, 1), "Labour Day"),
      h(addDays(easter, 39), "Ascension Day"),
      h(addDays(easter, 50), "Whit Monday"),
      h(d(year, 8, 1), "Swiss National Day"),
      h(d(year, 12, 24), "Christmas Eve"),
      h(d(year, 12, 25), "Christmas Day"),
      h(d(year, 12, 26), "St. Stephen's Day"),
      h(d(year, 12, 31), "New Year's Eve"),
    ];
  },
};

const TSX: HolidayCalendar = {
  completeYears: "all",
  holidays(year) {
    // Victoria Day: the Monday before May 25.
    const victoria = addDays(d(year, 5, 25), -(((weekdayOf(d(year, 5, 25)) + 6) % 7) || 7));
    return [
      h(nextMonday(d(year, 1, 1)), "New Year's Day"),
      h(nthWeekday(year, 2, 1, 3), "Family Day"),
      h(addDays(easterSunday(year), -2), "Good Friday"),
      h(victoria, "Victoria Day"),
      h(nextMonday(d(year, 7, 1)), "Canada Day"),
      h(nthWeekday(year, 8, 1, 1), "Civic Holiday"),
      h(nthWeekday(year, 9, 1, 1), "Labour Day"),
      h(nthWeekday(year, 10, 1, 2), "Thanksgiving Day"),
      ...christmasBoxing(year),
    ];
  },
  earlyCloses(year) {
    const eve = d(year, 12, 24);
    return isWeekday(eve) ? [{ date: dateKey(eve), close: "13:00", name: "Christmas Eve" }] : [];
  },
};

const ASX: HolidayCalendar = {
  completeYears: "all",
  holidays(year) {
    const easter = easterSunday(year);
    return [
      h(nextMonday(d(year, 1, 1)), "New Year's Day"),
      h(nextMonday(d(year, 1, 26)), "Australia Day"),
      h(addDays(easter, -2), "Good Friday"),
      h(addDays(easter, 1), "Easter Monday"),
      h(d(year, 4, 25), "Anzac Day"),
      h(nthWeekday(year, 6, 1, 2), "King's Birthday"),
      ...christmasBoxing(year),
    ];
  },
  earlyCloses(year) {
    return [d(year, 12, 24), d(year, 12, 31)]
      .filter(isWeekday)
      .map((date) => ({
        date: dateKey(date),
        close: "14:10",
        name: date.day === 24 ? "Christmas Eve" : "New Year's Eve",
      }));
  },
};

const JSE: HolidayCalendar = {
  completeYears: "all",
  holidays(year) {
    const easter = easterSunday(year);
    const sundayToMonday = (date: CalendarDate) => (weekdayOf(date) === 0 ? addDays(date, 1) : date);
    return [
      h(sundayToMonday(d(year, 1, 1)), "New Year's Day"),
      h(sundayToMonday(d(year, 3, 21)), "Human Rights Day"),
      h(addDays(easter, -2), "Good Friday"),
      h(addDays(easter, 1), "Family Day"),
      h(sundayToMonday(d(year, 4, 27)), "Freedom Day"),
      h(sundayToMonday(d(year, 5, 1)), "Workers' Day"),
      h(sundayToMonday(d(year, 6, 16)), "Youth Day"),
      h(sundayToMonday(d(year, 8, 9)), "National Women's Day"),
      h(sundayToMonday(d(year, 9, 24)), "Heritage Day"),
      h(sundayToMonday(d(year, 12, 16)), "Day of Reconciliation"),
      h(sundayToMonday(d(year, 12, 25)), "Christmas Day"),
      h(sundayToMonday(d(year, 12, 26)), "Day of Goodwill"),
    ];
  },
};

const JAPAN: HolidayCalendar = {
  completeYears: "all",
  holidays(year) {
    const offset = year - 1980;
    const leap = Math.floor(offset / 4);
    const vernal = Math.floor(20.8431 + 0.242194 * offset - leap);
    const autumnal = Math.floor(23.2488 + 0.242194 * offset - leap);

    const national: Holiday[] = [
      h(d(year, 1, 1), "New Year's Day"),
      h(nthWeekday(year, 1, 1, 2), "Coming of Age Day"),
      h(d(year, 2, 11), "National Foundation Day"),
      h(d(year, 2, 23), "Emperor's Birthday"),
      h(d(year, 3, vernal), "Vernal Equinox Day"),
      h(d(year, 4, 29), "Showa Day"),
      h(d(year, 5, 3), "Constitution Memorial Day"),
      h(d(year, 5, 4), "Greenery Day"),
      h(d(year, 5, 5), "Children's Day"),
      h(nthWeekday(year, 7, 1, 3), "Marine Day"),
      h(d(year, 8, 11), "Mountain Day"),
      h(nthWeekday(year, 9, 1, 3), "Respect for the Aged Day"),
      h(d(year, 9, autumnal), "Autumnal Equinox Day"),
      h(nthWeekday(year, 10, 1, 2), "Sports Day"),
      h(d(year, 11, 3), "Culture Day"),
      h(d(year, 11, 23), "Labour Thanksgiving Day"),
    ];

    const keys = new Set(national.map((x) => x.date));
    const extra: Holiday[] = [];

    // Citizens' holiday: a weekday sandwiched between two national holidays.
    for (const holiday of national) {
      const [y, m, day] = holiday.date.split("-").map(Number);
      const middle = addDays(d(y, m, day), 1);
      if (!keys.has(dateKey(middle)) && keys.has(dateKey(addDays(middle, 1))) && weekdayOf(middle) !== 0) {
        extra.push(h(middle, "Citizens' Holiday"));
      }
    }
    extra.forEach((x) => keys.add(x.date));

    // Substitute holiday: a holiday on Sunday moves to the next day that is not a holiday.
    for (const holiday of national) {
      const [y, m, day] = holiday.date.split("-").map(Number);
      const date = d(y, m, day);
      if (weekdayOf(date) !== 0) continue;
      let substitute = addDays(date, 1);
      while (keys.has(dateKey(substitute))) substitute = addDays(substitute, 1);
      keys.add(dateKey(substitute));
      extra.push(h(substitute, "Substitute Holiday"));
    }

    return [
      ...national,
      ...extra,
      h(d(year, 1, 2), "Market Holiday"),
      h(d(year, 1, 3), "Market Holiday"),
      h(d(year, 12, 31), "Market Holiday"),
    ];
  },
};

/**
 * NSE and BSE share one trading-holiday list, published by the exchanges each December.
 * Source for 2026: NSE circular FAOP71777. When the next year's list is published, add it here and
 * run `npm run generate-data`.
 */
const INDIA_PUBLISHED: Record<number, Holiday[]> = {
  2026: [
    { date: "2026-01-26", name: "Republic Day" },
    { date: "2026-03-03", name: "Holi" },
    { date: "2026-03-26", name: "Shri Ram Navami" },
    { date: "2026-03-31", name: "Shri Mahavir Jayanti" },
    { date: "2026-04-03", name: "Good Friday" },
    { date: "2026-04-14", name: "Dr. Baba Saheb Ambedkar Jayanti" },
    { date: "2026-05-01", name: "Maharashtra Day" },
    { date: "2026-05-28", name: "Bakri Id" },
    { date: "2026-06-26", name: "Muharram" },
    { date: "2026-09-14", name: "Ganesh Chaturthi" },
    { date: "2026-10-02", name: "Mahatma Gandhi Jayanti" },
    { date: "2026-10-20", name: "Dussehra" },
    { date: "2026-11-10", name: "Diwali Balipratipada" },
    { date: "2026-11-24", name: "Prakash Gurpurb Sri Guru Nanak Dev" },
    { date: "2026-12-25", name: "Christmas" },
  ],
};

const INDIA: HolidayCalendar = {
  completeYears: Object.keys(INDIA_PUBLISHED).map(Number),
  holidays(year) {
    if (INDIA_PUBLISHED[year]) return INDIA_PUBLISHED[year];
    // Until the exchange publishes the list, only fixed-date national holidays are known.
    return [
      h(d(year, 1, 26), "Republic Day"),
      h(d(year, 5, 1), "Maharashtra Day"),
      h(d(year, 8, 15), "Independence Day"),
      h(d(year, 10, 2), "Mahatma Gandhi Jayanti"),
      h(d(year, 12, 25), "Christmas"),
    ];
  },
};

/** HKEX and SGX share these published noon closes. See the calendar sources in README.md. */
function noonCloses(year: number): EarlyClose[] {
  const dates: EarlyClose[] = [];
  const eve = year === 2026 ? "2026-02-16" : year === 2027 ? "2027-02-05" : undefined;
  if (eve) dates.push({ date: eve, close: "12:00", name: "Lunar New Year's Eve" });
  for (const day of [24, 31]) {
    const date = d(year, 12, day);
    if (isWeekday(date)) {
      dates.push({ date: dateKey(date), close: "12:00", name: day === 24 ? "Christmas Eve" : "New Year's Eve" });
    }
  }
  return dates;
}

// HKEX CT/075/25 and CT/077/26. Saturday holidays do not automatically move to Monday.
const HONG_KONG: HolidayCalendar = {
  completeYears: [2026, 2027],
  holidays(year) {
    const easter = easterSunday(year);
    const list = [
      h(d(year, 1, 1), "New Year's Day"),
      h(addDays(easter, -2), "Good Friday"),
      h(d(year, 5, 1), "Labour Day"),
      h(d(year, 7, 1), "HKSAR Establishment Day"),
      h(d(year, 10, 1), "National Day"),
      h(d(year, 12, 25), "Christmas Day"),
    ];
    if (year === 2026) {
      list.push(
        ...[17, 18, 19].map((day) => h(d(year, 2, day), "Lunar New Year")),
        h(d(year, 4, 6), "Ching Ming Festival"),
        h(d(year, 4, 7), "Easter Monday (observed)"),
        h(d(year, 5, 25), "Buddha's Birthday"),
        h(d(year, 6, 19), "Tuen Ng Festival"),
        h(d(year, 10, 19), "Chung Yeung Festival"),
      );
    } else {
      list.push(h(addDays(easter, 1), "Easter Monday"));
    }
    if (year === 2027) {
      list.push(
        ...[8, 9].map((day) => h(d(year, 2, day), "Lunar New Year")),
        h(d(year, 4, 5), "Ching Ming Festival"),
        h(d(year, 5, 13), "Buddha's Birthday"),
        h(d(year, 6, 9), "Tuen Ng Festival"),
        h(d(year, 9, 16), "Mid-Autumn Festival (observed)"),
        h(d(year, 10, 8), "Chung Yeung Festival"),
        h(d(year, 12, 27), "First weekday after Christmas"),
      );
    }
    return list;
  },
  earlyCloses: noonCloses,
};

// SSE 2026 closure notice. The 2027 public holiday calendar is provisional pending the exchange notice.
const CHINA: HolidayCalendar = {
  completeYears: [2026],
  holidays(year) {
    const list = [
      h(d(year, 1, 1), "New Year's Day"),
      h(d(year, 5, 1), "Labour Day"),
      h(d(year, 10, 1), "National Day"),
      h(d(year, 10, 2), "National Day"),
      h(d(year, 10, 3), "National Day"),
    ];
    if (year === 2026 || year === 2027) {
      const spring = year === 2026 ? [16, 17, 18, 19, 20, 23] : [5, 8, 9, 10, 11, 12];
      list.push(
        ...spring.map((day) => h(d(year, 2, day), "Spring Festival")),
        h(d(year, 4, year === 2026 ? 6 : 5), "Qingming Festival"),
        ...[3, 4, 5].map((day) => h(d(year, 5, day), "Labour Day")),
        h(d(year, 6, year === 2026 ? 19 : 9), "Dragon Boat Festival"),
        h(d(year, 9, year === 2026 ? 25 : 15), "Mid-Autumn Festival"),
        ...[4, 5, 6, 7].map((day) => h(d(year, 10, day), "National Day")),
      );
    }
    if (year === 2026) list.push(h(d(year, 1, 2), "New Year's Day"));
    return list;
  },
};

// KRX extended breaks and special closures in 2026, Korean public holidays in 2027.
const KOREA: HolidayCalendar = {
  completeYears: [2026],
  holidays(year) {
    const list = [
      h(d(year, 1, 1), "New Year's Day"),
      h(nextMonday(d(year, 3, 1)), "Independence Movement Day"),
      h(nextMonday(d(year, 5, 1)), "Labour Day"),
      h(nextMonday(d(year, 5, 5)), "Children's Day"),
      h(d(year, 6, 6), "Memorial Day"),
      h(nextMonday(d(year, 7, 17)), "Constitution Day"),
      h(nextMonday(d(year, 8, 15)), "Liberation Day"),
      h(nextMonday(d(year, 10, 3)), "National Foundation Day"),
      h(nextMonday(d(year, 10, 9)), "Hangul Day"),
      h(nextMonday(d(year, 12, 25)), "Christmas Day"),
      h(d(year, 12, 31), "Year-end Closing"),
    ];
    if (year === 2026) {
      list.push(
        ...[16, 17, 18].map((day) => h(d(year, 2, day), "Seollal")),
        h(d(year, 5, 25), "Buddha's Birthday"),
        h(d(year, 6, 3), "Local Election Day"),
        ...[24, 25].map((day) => h(d(year, 9, day), "Chuseok")),
      );
    }
    if (year === 2027) {
      list.push(
        ...[8, 9].map((day) => h(d(year, 2, day), "Seollal")),
        ...[14, 15, 16].map((day) => h(d(year, 9, day), "Chuseok")),
      );
    }
    return list;
  },
};

// SGX follows Singapore's Ministry of Manpower calendar and publishes its own half days.
const SINGAPORE: HolidayCalendar = {
  completeYears: [2026, 2027],
  holidays(year) {
    const sundayToMonday = (date: CalendarDate) => (weekdayOf(date) === 0 ? addDays(date, 1) : date);
    const list = [
      h(sundayToMonday(d(year, 1, 1)), "New Year's Day"),
      h(addDays(easterSunday(year), -2), "Good Friday"),
      h(sundayToMonday(d(year, 5, 1)), "Labour Day"),
      h(sundayToMonday(d(year, 8, 9)), "National Day"),
      h(sundayToMonday(d(year, 12, 25)), "Christmas Day"),
    ];
    if (year === 2026) {
      list.push(
        ...[17, 18].map((day) => h(d(year, 2, day), "Lunar New Year")),
        h(d(year, 5, 27), "Hari Raya Haji"),
        h(d(year, 6, 1), "Vesak Day"),
        h(d(year, 11, 9), "Deepavali"),
      );
    }
    if (year === 2027) {
      list.push(
        h(d(year, 2, 8), "Lunar New Year"),
        h(d(year, 3, 10), "Hari Raya Puasa"),
        h(d(year, 5, 17), "Hari Raya Haji"),
        h(d(year, 5, 20), "Vesak Day"),
        h(d(year, 10, 28), "Deepavali"),
      );
    }
    return list;
  },
  earlyCloses: noonCloses,
};

export const CALENDARS = {
  US,
  UK,
  XETRA,
  EURONEXT,
  SIX,
  TSX,
  ASX,
  JSE,
  JAPAN,
  INDIA,
  HONG_KONG,
  CHINA,
  KOREA,
  SINGAPORE,
} satisfies Record<string, HolidayCalendar>;
