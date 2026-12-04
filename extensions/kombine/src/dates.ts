// Pure date helpers. "Day keys" are YYYY-MM-DD strings, which compare correctly as strings.
// A date-only due date is stored as 12:00 UTC on its date and means its UTC calendar date:
// read it in UTC and never shift it by the local zone. Timed due dates are read in local time.

export interface DueFields {
  due_date: string | null;
  due_date_has_time: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function dueDayKey(dueDate: string, hasTime: boolean): string {
  const d = new Date(dueDate);
  return hasTime ? localDayKey(d) : d.toISOString().slice(0, 10);
}

/** Wire form of a date-only due date: the 12:00 UTC anchor, which the API reads as its UTC date. */
export function dateOnlyDue(key: string): string {
  return `${key}T12:00:00.000Z`;
}

export type Bucket = "overdue" | "today" | "upcoming" | "none";

/** Compared by calendar day, not instant: a timed task due earlier today is "today", not overdue. */
export function dueBucket(task: DueFields, now = new Date()): Bucket {
  if (!task.due_date) return "none";
  const day = dueDayKey(task.due_date, task.due_date_has_time);
  const today = localDayKey(now);
  return day < today ? "overdue" : day === today ? "today" : "upcoming";
}

export function isSkippable(task: DueFields & { status: string; is_archived: boolean }, now = new Date()): boolean {
  if (task.status === "DONE" || task.is_archived || !task.due_date) return false;
  const bucket = dueBucket(task, now);
  return bucket === "overdue" || bucket === "today";
}

/** Tomorrow, keeping the time of day for a timed task; date-only otherwise. */
export function postponeToTomorrow(task: DueFields, now = new Date()): DueFields {
  if (task.due_date && task.due_date_has_time) {
    const due = new Date(task.due_date);
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, due.getHours(), due.getMinutes());
    return { due_date: t.toISOString(), due_date_has_time: true };
  }
  return { due_date: dateOnlyDue(addDays(localDayKey(now), 1)), due_date_has_time: false };
}

/** Due fields from a date picker value; `fullDay` means the user picked a date without a time. */
export function dueFromPicker(date: Date | null | undefined, fullDay: boolean): DueFields {
  if (!date) return { due_date: null, due_date_has_time: false };
  if (fullDay) return { due_date: dateOnlyDue(localDayKey(date)), due_date_has_time: false };
  return { due_date: date.toISOString(), due_date_has_time: true };
}

/** Date picker value for a task: a date-only due date becomes local midnight of its calendar date, with Raycast's full-day mark (1 ms). */
export function pickerValue(task: DueFields): Date | null {
  if (!task.due_date) return null;
  if (task.due_date_has_time) return new Date(task.due_date);
  const [y, m, d] = dueDayKey(task.due_date, false).split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 1);
}

export function formatDue(task: DueFields, now = new Date()): string {
  if (!task.due_date) return "";
  const key = dueDayKey(task.due_date, task.due_date_has_time);
  const today = localDayKey(now);
  const [y, m, d] = key.split("-").map(Number);
  const day =
    key === today
      ? "Today"
      : key === addDays(today, 1)
        ? "Tomorrow"
        : key === addDays(today, -1)
          ? "Yesterday"
          : new Date(y, m - 1, d).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: y === now.getFullYear() ? undefined : "numeric",
            });
  if (!task.due_date_has_time) return day;
  const time = new Date(task.due_date).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return `${day} ${time}`;
}
