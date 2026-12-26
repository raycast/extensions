import type { calendar_v3 } from "@googleapis/calendar";
import { getEventStartTime } from "./all-calendars";

/** An event together with the calendar it was listed from. */
export type AgendaEvent = calendar_v3.Schema$Event & { calendarId: string };

/** The most items a widget list shows. */
export const MAX_AGENDA_ITEMS = 12;

/** Local midnight at the start of the day that contains `now`. */
export function startOfDay(now: Date) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return start;
}

/** Local midnight at the start of the next day. Uses calendar arithmetic so daylight-saving days stay correct. */
export function startOfNextDay(now: Date) {
  const start = startOfDay(now);
  start.setDate(start.getDate() + 1);
  return start;
}

/** All-day events use `date` instead of `dateTime`. */
export function isAllDayEvent(event: calendar_v3.Schema$Event) {
  return !event.start?.dateTime && !!event.start?.date;
}

/**
 * End of an event in milliseconds. All-day events end at the local midnight of their exclusive end date.
 * Falls back to the start when Google omits the end.
 */
export function getEventEndTime(event: calendar_v3.Schema$Event) {
  const value = event.end?.dateTime ?? (event.end?.date ? `${event.end.date}T00:00:00` : undefined);
  return value ? new Date(value).getTime() : getEventStartTime(event);
}

/** Whether the signed-in user declined the invitation. */
export function isDeclinedBySelf(event: calendar_v3.Schema$Event) {
  return event.attendees?.some((attendee) => attendee.self && attendee.responseStatus === "declined") ?? false;
}

/**
 * Events for today's agenda: on today's calendar day, not cancelled, not declined by the user, and not finished yet.
 * All-day events stay for the whole day and come first.
 */
export function selectTodaysAgenda<T extends calendar_v3.Schema$Event>(
  events: T[],
  now = new Date(),
  options: { showDeclined?: boolean } = {},
): T[] {
  const dayStart = startOfDay(now).getTime();
  const dayEnd = startOfNextDay(now).getTime();

  const selected = events.filter((event) => {
    if (event.status === "cancelled") return false;
    if (!options.showDeclined && isDeclinedBySelf(event)) return false;

    const start = getEventStartTime(event);
    if (Number.isNaN(start) || start >= dayEnd) return false;

    const end = getEventEndTime(event);
    if (isAllDayEvent(event)) {
      // An all-day event that ends exactly at today's midnight belongs to the previous day.
      return Number.isNaN(end) || end > dayStart;
    }
    // Ongoing events stay until they end; zero-length events stay until their start has passed.
    return Number.isNaN(end)
      ? start >= now.getTime()
      : end > now.getTime() || (end === start && start >= now.getTime());
  });

  return [
    ...selected.filter((event) => isAllDayEvent(event)).sort(compareAgendaEvents),
    ...selected.filter((event) => !isAllDayEvent(event)).sort(compareAgendaEvents),
  ];
}

/** Orders events by start, then end, then title and ID, so events from several calendars always merge the same way. */
export function compareAgendaEvents(a: calendar_v3.Schema$Event, b: calendar_v3.Schema$Event) {
  return (
    getEventStartTime(a) - getEventStartTime(b) ||
    getEventEndTime(a) - getEventEndTime(b) ||
    (a.summary ?? "").localeCompare(b.summary ?? "") ||
    (a.id ?? "").localeCompare(b.id ?? "")
  );
}

/** The HTTP status of a Google API error, if it has one. */
export function getErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const value = error as { status?: unknown; code?: unknown; response?: { status?: unknown } };
  for (const status of [value.response?.status, value.status, value.code]) {
    if (typeof status === "number") return status;
  }
  return undefined;
}

/**
 * Combines the results of loading several calendars. A calendar that no longer exists (404) is skipped. Any other
 * failure is thrown, so the widget shows an error with Retry instead of an agenda that silently misses events.
 */
export function collectCalendarResults<T>(results: PromiseSettledResult<T[]>[]): T[] {
  const failure = results.find(
    (result): result is PromiseRejectedResult => result.status === "rejected" && getErrorStatus(result.reason) !== 404,
  );
  if (failure) throw failure.reason;
  return results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
}

/** The error every step of a load throws once the shared deadline has passed. */
export function timeoutError() {
  return new Error("Loading events timed out.");
}

/** A shared deadline for one load, so every request gets only the time that's left. */
export function createDeadline(totalMs: number, now = () => Date.now()) {
  const end = now() + totalMs;
  return {
    remaining() {
      const left = end - now();
      if (left <= 0) throw timeoutError();
      return left;
    },
  };
}

export type Deadline = ReturnType<typeof createDeadline>;

/**
 * Waits for `promise`, but fails with a timeout once `timeoutMs` has passed, even if the promise never settles.
 * Used for steps that can't be cancelled, such as reading the stored Google tokens.
 */
export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(timeoutError()), Math.max(0, timeoutMs));
  });
  try {
    return await Promise.race([promise, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Loads the agenda within one deadline that starts before the access token is read, so refreshing an expired token
 * and the calendar requests together never run longer than the deadline. `remaining()` throws once it has passed.
 */
export async function loadWithinDeadline<T>(
  deadline: Deadline,
  getAccessToken: (timeoutMs: number) => Promise<string | undefined>,
  load: (token: string, deadline: Deadline) => Promise<T>,
): Promise<T | null> {
  const token = await withTimeout(
    Promise.resolve().then(() => getAccessToken(deadline.remaining())),
    deadline.remaining(),
  );
  if (!token) return null;
  deadline.remaining();
  return load(token, deadline);
}

/**
 * A stable, unique ID for an item. Recurring instances have their own IDs, and the same event can appear on two
 * calendars, so the calendar ID is part of it.
 */
export function getAgendaItemId(event: AgendaEvent) {
  return `${event.calendarId}/${event.id ?? event.iCalUID ?? getEventStartTime(event)}`;
}

/** Removes the same event listed from more than one calendar, and any repeated item ID. */
export function dedupeAgendaEvents(events: AgendaEvent[]) {
  const seen = new Set<string>();
  return events.filter((event) => {
    const keys = [getAgendaItemId(event)];
    if (event.iCalUID) keys.push(`${event.iCalUID}@${event.start?.dateTime ?? event.start?.date ?? ""}`);
    if (keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  });
}

/** The video call link of an event, if it has one. */
export function getMeetingUrl(event: calendar_v3.Schema$Event) {
  const entryPoints = event.conferenceData?.entryPoints ?? [];
  return (
    entryPoints.find((entry) => entry.entryPointType === "video" && entry.uri)?.uri ?? event.hangoutLink ?? undefined
  );
}

function formatTime(time: number, locale?: string) {
  return new Date(time).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

/** "All day", a start and end time, or just the start time for events without an end. */
export function formatAgendaTime(event: calendar_v3.Schema$Event, locale?: string) {
  if (isAllDayEvent(event)) return "All day";
  const start = getEventStartTime(event);
  if (Number.isNaN(start)) return "";
  const end = getEventEndTime(event);
  const startText = formatTime(start, locale);
  return Number.isNaN(end) || end === start ? startText : `${startText} – ${formatTime(end, locale)}`;
}

/** Whether a timed event is happening right now. */
export function isHappeningNow(event: calendar_v3.Schema$Event, now = new Date()) {
  if (isAllDayEvent(event)) return false;
  const start = getEventStartTime(event);
  const end = getEventEndTime(event);
  return !Number.isNaN(start) && !Number.isNaN(end) && start <= now.getTime() && now.getTime() < end;
}
