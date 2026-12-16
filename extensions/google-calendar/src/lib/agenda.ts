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
 * All-day events stay for the whole day. The input order is kept, with all-day events moved to the top.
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
    ...selected.filter((event) => isAllDayEvent(event)),
    ...selected.filter((event) => !isAllDayEvent(event)).sort((a, b) => getEventStartTime(a) - getEventStartTime(b)),
  ];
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
