import {
  Calendar,
  calendarLabel,
  convertGregorianToHijri,
  convertHijriToGregorian,
  gregorianToJdn,
  GregorianDate,
  jdnToGregorian,
  numericDate,
} from "./utils";

export function countdown(days: number) {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

// Evening observances use the civil date on which the night starts.
export function upcomingDays(today: GregorianDate, calendar: Calendar) {
  const current = convertGregorianToHijri(today, calendar);
  const todayNumber = gregorianToJdn(today);
  function next(name: string, month: number, day: number, keywords: string[], evening = false) {
    let hijri = { year: current.year, month, day };
    let gregorian = convertHijriToGregorian(hijri, calendar);
    if (gregorianToJdn(gregorian) < todayNumber) {
      hijri = { ...hijri, year: current.year + 1 };
      gregorian = convertHijriToGregorian(hijri, calendar);
    }
    const days = gregorianToJdn(gregorian) - todayNumber;
    return { name, keywords, hijri, gregorian, days, evening, source: calendarLabel(hijri, calendar) };
  }
  return [
    next("Islamic New Year", 1, 1, ["Hijri New Year", "رأس السنة الهجرية", "Hicri Yılbaşı"]),
    next("Ashura", 1, 10, ["عاشوراء", "Aşure"]),
    next("Mawlid", 3, 11, ["Milad", "المولد النبوي", "Mevlid Kandili"], true),
    next("Start of Ramadan", 9, 1, ["Fasting", "رمضان", "Ramazan"]),
    next("Laylat al-Qadr", 9, 26, ["Night of Power", "ليلة القدر", "Kadir Gecesi"], true),
    next("Eid al-Fitr", 10, 1, ["عيد الفطر", "Ramazan Bayramı"]),
    next("Day of Arafah", 12, 9, ["Hajj", "يوم عرفة", "Arefe"]),
    next("Eid al-Adha", 12, 10, ["عيد الأضحى", "Kurban Bayramı"]),
  ].sort((a, b) => a.days - b.days);
}

export type Observance = ReturnType<typeof upcomingDays>[number];

export function dayTitle(event: Observance) {
  return event.evening ? `${event.name} (evening)` : event.name;
}

function compactDate(date: GregorianDate) {
  return numericDate(date).replaceAll("-", "");
}

// All fields come from the fixed observance list. Date-only values avoid time zone shifts.
export function calendarFile(event: Observance, now = new Date()) {
  const start = compactDate(event.gregorian);
  const end = compactDate(jdnToGregorian(gregorianToJdn(event.gregorian) + 1));
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Hijri Converter//Islamic Days//EN",
    "BEGIN:VEVENT",
    `UID:${event.hijri.year}-${event.hijri.month}-${event.hijri.day}-${start}@hijri-converter`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${dayTitle(event)}`,
    `DESCRIPTION:${event.source} calendar. Local observance may vary.`,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
