import { deadlineLabel } from "./tasks";

export type PickPeriod = "day" | "week" | "month" | "quarter" | "year";

export const PICK_PREFIX = "pick:";

export const PICK_OPTIONS: { value: `pick:${PickPeriod}`; title: string; dateTitle: string }[] = [
  { value: "pick:day", title: "Pick a Day…", dateTitle: "Day" },
  { value: "pick:week", title: "Pick a Week…", dateTitle: "Any Day in the Week" },
  { value: "pick:month", title: "Pick a Month…", dateTitle: "Any Day in the Month" },
  { value: "pick:quarter", title: "Pick a Quarter…", dateTitle: "Any Day in the Quarter" },
  { value: "pick:year", title: "Pick a Year…", dateTitle: "Any Day in the Year" },
];

export function pickPeriod(deadline: string): PickPeriod | undefined {
  return deadline.startsWith(PICK_PREFIX) ? (deadline.slice(PICK_PREFIX.length) as PickPeriod) : undefined;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function mondayOf(date: Date): Date {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}

/**
 * PerspecTask's week id: Monday-based weeks, week 1 is the week that holds January 1,
 * and the year is the year of that numbering (the week of Mon 28 Dec 2026 is w-1-2027).
 */
export function weekId(date: Date): string {
  const monday = mondayOf(date);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const year = sunday.getFullYear() > monday.getFullYear() ? sunday.getFullYear() : monday.getFullYear();
  const firstMonday = mondayOf(new Date(year, 0, 1));
  const week = Math.round((monday.getTime() - firstMonday.getTime()) / (7 * DAY_MS)) + 1;
  return `w-${week}-${year}`;
}

/** The column id PerspecTask stores for a period that contains `date`. */
export function columnId(period: PickPeriod, date: Date): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  switch (period) {
    case "day":
      return `d-${date.getDate()}-${month}-${year}`;
    case "week":
      return weekId(date);
    case "month":
      return `m-${month}-${year}`;
    case "quarter":
      return `q-${Math.floor((month - 1) / 3) + 1}-${year}`;
    case "year":
      return `y-${year}`;
  }
}

/** What to send as `deadline`: a preset keyword, a column id for a picked period, or nothing. */
export function resolveDeadline(deadline: string, date: Date | null): string | undefined {
  const period = pickPeriod(deadline);
  if (!period) return deadline || undefined;
  return date ? columnId(period, date) : undefined;
}

/** The period a picked date stands for, shown under the date picker. */
export function pickedPeriodLabel(deadline: string, date: Date | null): string | undefined {
  const id = resolveDeadline(deadline, date);
  return id && pickPeriod(deadline) ? deadlineLabel(id) : undefined;
}
