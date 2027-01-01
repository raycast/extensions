import type { Recurrence, Reminder } from "./types";

/** RemCTL dates are local wall-clock ISO strings without an offset; JS parses those as local time. */
export function parseLocal(value?: string | null): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Reminders lists a reminder at displayDate when it differs from dueDate (see docs/commands.md). */
export function shownDate(reminder: Reminder): Date | undefined {
  return parseLocal(reminder.displayDate ?? reminder.dueDate);
}

/** Raycast's date pickers mark an all-day value by setting its milliseconds to 1. */
export function asFullDay(date: Date) {
  const day = new Date(date);
  day.setHours(0, 0, 0, 1);
  return day;
}

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function dayDiff(date: Date, from = new Date()) {
  return Math.round((startOfDay(date).getTime() - startOfDay(from).getTime()) / 86_400_000);
}

export function isOverdue(reminder: Reminder, now = new Date()) {
  const date = shownDate(reminder);
  if (!date || reminder.completed) return false;
  return reminder.allDay ? dayDiff(date, now) < 0 : date.getTime() < now.getTime();
}

/** Due today or earlier: the same rule as `remctl today`. */
export function isDueByToday(reminder: Reminder, now = new Date()) {
  const date = shownDate(reminder);
  return !!date && dayDiff(date, now) <= 0;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The deterministic forms RemCTL accepts: `YYYY-MM-DD` (all-day) or `YYYY-MM-DD HH:MM`. */
export function toRemctlDue(date: Date, allDay: boolean) {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return allDay ? day : `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: "long" });
const shortDate = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
const longDate = new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" });
const longDay = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });

export function formatTime(date: Date) {
  return time.format(date);
}

/** "Today", "Tomorrow", "Friday", "Mon, 8 Dec", "Yesterday". */
export function relativeDay(date: Date, now = new Date()) {
  const diff = dayDiff(date, now);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff < 7) return weekday.format(date);
  return shortDate.format(date);
}

/** Compact due label for list rows: "11:00", "Tomorrow 9:30", "Fri", "8 Dec". */
export function dueLabel(reminder: Reminder, now = new Date()) {
  const date = shownDate(reminder);
  if (!date) return undefined;
  const day = relativeDay(date, now);
  if (reminder.allDay) return day;
  return dayDiff(date, now) === 0 ? formatTime(date) : `${day} ${formatTime(date)}`;
}

export function fullDue(reminder: Reminder) {
  const date = shownDate(reminder);
  if (!date) return undefined;
  return reminder.allDay ? longDay.format(date) : longDate.format(date);
}

const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ordinals: Record<number, string> = { 1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth", [-1]: "last" };

/** "Every week on Thursday", "Every 2 months on the last Friday". */
export function describeRecurrence(rule?: Recurrence) {
  if (!rule) return undefined;
  const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[rule.frequency] ?? rule.frequency;
  const every = rule.interval && rule.interval > 1 ? `Every ${rule.interval} ${unit}s` : `Every ${unit}`;
  const detailed = rule.daysOfWeekDetailed?.filter((d) => d.weekNumber !== 0);
  let on = "";
  if (detailed?.length) {
    on = ` on the ${detailed.map((d) => `${ordinals[d.weekNumber] ?? `#${d.weekNumber}`} ${weekdayNames[d.dayOfTheWeek - 1]}`).join(", ")}`;
  } else if (rule.daysOfWeek?.length) {
    on = ` on ${rule.daysOfWeek.map((d) => weekdayNames[d - 1]).join(", ")}`;
  } else if (rule.daysOfMonth?.length) {
    on = ` on day ${rule.daysOfMonth.join(", ")}`;
  }
  const count = rule.occurrenceCount ? `, ${rule.occurrenceCount} times` : "";
  return `${every}${on}${count}`;
}

/** Quick schedule targets, keeping a timed reminder's time of day. */
export function schedulePresets(reminder?: Reminder, now = new Date()) {
  const current = reminder ? shownDate(reminder) : undefined;
  const keepTime = current && reminder && !reminder.allDay;
  const at = (day: Date) => {
    const target = new Date(day);
    if (keepTime) target.setHours(current.getHours(), current.getMinutes(), 0, 0);
    return { date: target, allDay: !keepTime };
  };
  const today = startOfDay(now);
  const saturday = addDays(today, (6 - today.getDay() + 7) % 7 || 7);
  const monday = addDays(today, (8 - today.getDay()) % 7 || 7);
  const tonight = new Date(today);
  tonight.setHours(21, 0, 0, 0);
  return [
    { title: "Today", ...at(today) },
    { title: "Tonight", date: tonight, allDay: false },
    { title: "Tomorrow", ...at(addDays(today, 1)) },
    { title: "This Weekend", ...at(saturday) },
    { title: "Next Week", ...at(monday) },
  ];
}
