const MONTHS = [
  "Muharram",
  "Safar",
  "Rabi al-Awwal",
  "Rabi al-Thani",
  "Jumada al-Ula",
  "Jumada al-Akhirah",
  "Rajab",
  "Sha'ban",
  "Ramadan",
  "Shawwal",
  "Dhu al-Qa'dah",
  "Dhu al-Hijjah",
];

const DAY_MS = 24 * 60 * 60 * 1000;

const formatter = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
});

export type HijriDate = { day: number; month: number; year: number };

/** The Umm al-Qura Hijri date for a civil date, shifted by the user's moon-sighting adjustment in days. */
export function toHijri(date: Date, adjustmentDays: number): HijriDate {
  // Shift calendar days from local noon, not 24-hour blocks, so a daylight saving change can't slip a day.
  const shifted = new Date(date.getFullYear(), date.getMonth(), date.getDate() + adjustmentDays, 12);
  const parts = formatter.formatToParts(shifted);
  const read = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? "0", 10);
  return { day: read("day"), month: read("month"), year: read("year") };
}

export function monthName(month: number): string {
  return MONTHS[month - 1] ?? "";
}

export function formatHijri(h: HijriDate, withYear = true): string {
  return withYear ? `${h.day} ${monthName(h.month)} ${h.year}` : `${h.day} ${monthName(h.month)}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}

/** Days from `from` until the first day whose Hijri date matches, searching up to `limit` days ahead. */
function daysUntil(from: Date, adjustment: number, match: (h: HijriDate) => boolean, limit = 400): number | undefined {
  const start = startOfDay(from);
  for (let i = 0; i <= limit; i++) {
    if (match(toHijri(new Date(start.getTime() + i * DAY_MS), adjustment))) return i;
  }
  return undefined;
}

export function inDays(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

export type UpcomingDate = {
  id: string;
  title: string;
  when: string;
  kind: "calendar" | "moon" | "star";
};

/**
 * The dates worth a glance, for the end of the Today list: the Hijri date, the next white days
 * (the 13th to 15th of each month, when fasting is recommended), and the next of Ramadan, Eid al-Fitr or Eid al-Adha.
 */
export function upcomingDates(now: Date, adjustment: number): UpcomingDate[] {
  const today = toHijri(now, adjustment);
  const dates: UpcomingDate[] = [{ id: "hijri", title: formatHijri(today), when: "today", kind: "calendar" }];

  const white = daysUntil(now, adjustment, (h) => h.day >= 13 && h.day <= 15, 60);
  if (white !== undefined) {
    dates.push({
      id: "white-days",
      title: "White days",
      when: inDays(white),
      kind: "moon",
    });
  }

  const big = [
    {
      id: "ramadan",
      title: "Ramadan",
      days: today.month === 9 ? undefined : daysUntil(now, adjustment, (h) => h.month === 9 && h.day === 1),
    },
    {
      id: "eid-fitr",
      title: "Eid al-Fitr",
      days: daysUntil(now, adjustment, (h) => h.month === 10 && h.day === 1),
    },
    {
      id: "eid-adha",
      title: "Eid al-Adha",
      days: daysUntil(now, adjustment, (h) => h.month === 12 && h.day === 10),
    },
  ]
    .filter((d): d is { id: string; title: string; days: number } => d.days !== undefined)
    .sort((a, b) => a.days - b.days);

  // The Hijri row already says it's Ramadan, so during Ramadan the next big date is Eid al-Fitr.
  if (big[0]) {
    dates.push({
      id: big[0].id,
      title: big[0].title,
      when: inDays(big[0].days),
      kind: "star",
    });
  }
  return dates;
}
