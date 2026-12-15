import { isEmail } from "./text";
import { addDays, formatTime, parseLeafTime, spanFromApi, spanToApi, startOfDay, toDateString } from "./time";
import type { MoveScope } from "./types";

// What Raycast AI sends and gets back: ISO 8601 times, and all-day events as the first and last day included

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const LEADING_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

type Span = { start: string; end: string; allDay: boolean };

/** Which events of a repeating one a change covers, as a confirmation says it. */
export const SCOPE_NAMES: Record<MoveScope, string> = {
  this: "This event",
  following: "This and following",
  all: "All events",
};

/**
 * A date or time Raycast AI gave: ISO 8601, where a time without an offset is local and a date alone is local midnight.
 *
 * @throws Error naming the field when it isn't a date or time.
 */
export function parseToolTime(text: string, field: string): Date {
  const date = parseLeafTime(text.trim());
  if (Number.isNaN(date.getTime()) || !isCalendarDate(text.trim())) {
    throw new Error(`The ${field} "${text}" isn't a date or time. Use ISO 8601, like 2026-12-10T15:00:00.`);
  }

  return date;
}

// Date Rolls 2026-02-30 Over To March 2, So The Written Day Has To Exist
function isCalendarDate(text: string): boolean {
  const parts = LEADING_DATE.exec(text);
  if (!parts) {
    return true;
  }

  const [year, month, day] = parts.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * The range to look in: `from` and `days` fill in what's missing, and an end given as a date alone includes that day.
 *
 * @throws Error when the end isn't after the start.
 */
export function toolRange(
  input: { start?: string; end?: string },
  from: Date,
  days: number,
): { start: Date; end: Date } {
  const start = input.start ? parseToolTime(input.start, "start") : from;
  const end = input.end
    ? DATE_ONLY.test(input.end.trim())
      ? addDays(parseToolTime(input.end, "end"), 1)
      : parseToolTime(input.end, "end")
    : addDays(startOfDay(start), days);

  if (end <= start) {
    throw new Error("The end must be after the start.");
  }

  return { start, end };
}

/** An event's span for Raycast AI: timed events as Leaf Calendar sends them, all-day events ending on their last day. */
export function spanForTool(item: Span): { start: string; end: string } {
  if (!item.allDay) {
    return { start: item.start, end: item.end };
  }

  const { start, end } = spanFromApi(item);
  return { start: toDateString(start), end: toDateString(end) };
}

/**
 * An event's new span from an edit, as Leaf Calendar's params: a new start without an end keeps the length, and
 * all-day stays as it was unless the edit says otherwise. Nothing when the edit doesn't touch the time.
 *
 * @throws Error when a time isn't valid, the end isn't after the start, or an all-day event turns timed without times.
 */
export function editedSpan(
  current: Span,
  edit: { start?: string; end?: string; allDay?: boolean },
): { start: string; end: string } | undefined {
  if (edit.start === undefined && edit.end === undefined && edit.allDay === undefined) {
    return undefined;
  }

  const allDay = edit.allDay ?? current.allDay;
  if (current.allDay && !allDay && !(edit.start && edit.end)) {
    throw new Error("Give a start and an end time to make an all-day event timed.");
  }

  const was = spanFromApi(current);
  const start = edit.start ? parseToolTime(edit.start, "start") : was.start;
  if (edit.end) {
    return spanToApi(start, parseToolTime(edit.end, "end"), allDay);
  }

  // A Timed Event Ending At Midnight Turns All-Day Ending The Day Before, Since It Doesn't Reach Into That Day
  const endsAtMidnight = !current.allDay && was.end > was.start && was.end.getTime() === startOfDay(was.end).getTime();
  const lastDay = allDay && endsAtMidnight ? addDays(was.end, -1) : was.end;
  if (!edit.start) {
    return spanToApi(start, lastDay, allDay);
  }

  // Moved: Same Number Of Days, Or The Same Length (whole days, so daylight saving time can't shift the last one)
  const end = allDay
    ? addDays(start, Math.round((startOfDay(lastDay).getTime() - startOfDay(was.start).getTime()) / 86_400_000))
    : new Date(start.getTime() + (was.end.getTime() - was.start.getTime()));
  return spanToApi(start, end, allDay);
}

/**
 * Guests' emails after adding and removing some, compared without case. Nothing when the list doesn't change.
 *
 * @throws Error when an added guest isn't an email address.
 */
export function editedGuests(current: string[], add: string[] = [], remove: string[] = []): string[] | undefined {
  const wrong = add.find((email) => !isEmail(email.trim()));
  if (wrong) {
    throw new Error(`"${wrong}" isn't an email address. Find people's emails with Search People.`);
  }

  const key = (email: string) => email.trim().toLowerCase();
  const removed = new Set(remove.map(key));
  const guests = current.filter((email) => !removed.has(key(email)));
  const known = new Set(guests.map(key));
  for (const email of add) {
    if (!known.has(key(email))) {
      known.add(key(email));
      guests.push(email.trim());
    }
  }

  return guests.length === current.length && guests.every((email, i) => email === current[i]) ? undefined : guests;
}

/**
 * Guests' emails for a new event, trimmed and without repeats.
 *
 * @throws Error when one isn't an email address.
 */
export function newGuests(emails: string[] = []): string[] | undefined {
  return editedGuests([], emails);
}

/** When an event happens, with its date, for a confirmation: "Thu, Dec 10, 3:00 PM – 4:00 PM" or "Thu, Dec 10, all day". */
export function formatEventTime(item: Span, locale?: string): string {
  const { start, end } = spanFromApi(item);
  const day = (date: Date) => date.toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric" });
  const sameDay = startOfDay(start).getTime() === startOfDay(end).getTime();

  if (item.allDay) {
    return sameDay ? `${day(start)}, all day` : `${day(start)} – ${day(end)}, all day`;
  }

  return sameDay
    ? `${day(start)}, ${formatTime(start, locale)} – ${formatTime(end, locale)}`
    : `${day(start)}, ${formatTime(start, locale)} – ${day(end)}, ${formatTime(end, locale)}`;
}
