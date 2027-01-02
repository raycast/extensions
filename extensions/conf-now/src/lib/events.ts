import { getEventDicts } from "./calendar";
import { CalendarEvent, createEvent } from "./event";
import type { Prefs } from "./prefs";

const MINUTE_MS = 60 * 1000;

export type ListingKind = "none" | "upcoming" | "earlier-today" | "all-today";

export interface EventListing {
  kind: ListingKind;
  events: CalendarEvent[];
}

// True if the given date/time is in the past
export function isTimeInPast(date: Date, now: Date): boolean {
  return date.getTime() < now.getTime();
}

// True if the given date/time is within +/- the threshold around now
export function isTimeUpcoming(date: Date, thresholdMins: number, now: Date): boolean {
  const thresholdMs = thresholdMins * MINUTE_MS;
  return date.getTime() - thresholdMs < now.getTime() && now.getTime() <= date.getTime() + thresholdMs;
}

// True if the event has started and not yet ended
function isInProgress(event: CalendarEvent, now: Date): boolean {
  return event.start.getTime() <= now.getTime() && event.end.getTime() > now.getTime();
}

// True if the event has not ended and starts within the threshold or is in
// progress; a meeting that ended moments ago counts as past, not upcoming
function isUpcomingOrInProgress(event: CalendarEvent, thresholdMins: number, now: Date): boolean {
  if (isTimeInPast(event.end, now)) {
    return false;
  }
  return isTimeUpcoming(event.start, thresholdMins, now) || isInProgress(event, now);
}

// Upcoming and in-progress events are listed chronologically (by start), then
// past events reverse-chronologically, and all-day events last
export function getEventSortKey(event: CalendarEvent, thresholdMins: number, now: Date): number {
  if (event.isAllDay) {
    return Number.MAX_SAFE_INTEGER;
  }
  if (isUpcomingOrInProgress(event, thresholdMins, now)) {
    return event.start.getTime();
  }
  if (isTimeInPast(event.start, now)) {
    return Number.MAX_SAFE_INTEGER - 1 - event.end.getTime();
  }
  return 0;
}

// Decide which of today's events (with conference URLs) to display. Only timed
// events decide the listing kind; all-day events are always appended last.
export function selectEvents(allEvents: CalendarEvent[], thresholdMins: number, now: Date = new Date()): EventListing {
  const allDay = allEvents.filter((event) => event.isAllDay);
  const timed = allEvents.filter((event) => !event.isAllDay);
  if (timed.length === 0) {
    return allDay.length > 0 ? { kind: "all-today", events: allDay } : { kind: "none", events: [] };
  }

  const sortKey = (event: CalendarEvent) => getEventSortKey(event, thresholdMins, now);
  const upcoming = timed.filter((event) => isUpcomingOrInProgress(event, thresholdMins, now));
  let past = timed.filter((event) => isTimeInPast(event.end, now));

  // If both upcoming and past events exist, only keep the most recent past one
  if (upcoming.length > 0 && past.length > 1) {
    past = [past.reduce((best, event) => (event.end.getTime() > best.end.getTime() ? event : best))];
  }

  const toDisplay = [...new Set([...past, ...upcoming])].sort((a, b) => sortKey(a) - sortKey(b));

  if (upcoming.length === 0 && past.length > 0) {
    return { kind: "earlier-today", events: [...toDisplay, ...allDay] };
  }
  if (upcoming.length === 0) {
    return { kind: "all-today", events: [...timed, ...allDay] };
  }
  return { kind: "upcoming", events: [...toDisplay, ...allDay] };
}

export async function getEventListing(prefs: Prefs): Promise<EventListing> {
  const now = new Date();
  const eventDicts = await getEventDicts(prefs);
  const allEvents = eventDicts
    .map((eventDict, index) => createEvent(eventDict, index, prefs))
    .filter((event) => event.conferenceUrl && !Number.isNaN(event.end.getTime()));
  return selectEvents(allEvents, prefs.eventTimeThresholdMins, now);
}

// The event time as displayed in the list ("All-Day" for all-day events)
export function formatEventTime(event: CalendarEvent, timeSystem: Prefs["timeSystem"]): string {
  if (event.isAllDay) {
    return "All-Day";
  }
  const hours = event.start.getHours();
  const minutes = String(event.start.getMinutes()).padStart(2, "0");
  if (timeSystem === "24-hour") {
    return `${String(hours).padStart(2, "0")}:${minutes}`;
  }
  const hours12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hours12}:${minutes}${hours < 12 ? "am" : "pm"}`;
}
