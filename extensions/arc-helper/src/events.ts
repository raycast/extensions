import { Color } from "@raycast/api";
import { EventTimer } from "./api";
import { formatDuration } from "./format";

export type EventStatus = "active" | "upcoming" | "later" | "ended";

export interface EventWithStatus extends EventTimer {
  status: EventStatus;
  startDate: Date;
  endDate: Date;
  minutesUntil: number;
}

const UPCOMING_WINDOW_MINUTES = 60;

/** Value of the "map" preference that shows events on every map. */
export const ALL_MAPS = "all";

export const EVENT_STATUS: Record<EventStatus, { section: string; label: string; detail: string; color: Color }> = {
  active: { section: "Active Now", label: "Active", detail: "ACTIVE NOW", color: Color.Green },
  upcoming: { section: "Starting Soon", label: "Soon", detail: "Starting soon", color: Color.Yellow },
  later: { section: "Later", label: "Later", detail: "Later", color: Color.SecondaryText },
  ended: { section: "Ended", label: "Ended", detail: "Ended", color: Color.SecondaryText },
};

export function withStatus(event: EventTimer, now: number): EventWithStatus {
  const minutesUntil = Math.max(0, Math.ceil((event.startTime - now) / 60000));
  const status: EventStatus =
    now >= event.endTime
      ? "ended"
      : now >= event.startTime
        ? "active"
        : minutesUntil <= UPCOMING_WINDOW_MINUTES
          ? "upcoming"
          : "later";
  return { ...event, status, startDate: new Date(event.startTime), endDate: new Date(event.endTime), minutesUntil };
}

export function eventKey(event: EventTimer): string {
  return `${event.name}-${event.map}-${event.startTime}`;
}

/** Events that haven't ended, on `map` unless it is {@link ALL_MAPS}, active first and then by start time. */
export function currentEvents(events: EventTimer[], now: number, map: string = ALL_MAPS): EventWithStatus[] {
  return events
    .filter((event) => event.endTime > now && (map === ALL_MAPS || event.map === map))
    .map((event) => withStatus(event, now))
    .sort((a, b) => Number(b.status === "active") - Number(a.status === "active") || a.startTime - b.startTime);
}

/** The next time any event starts or ends, when a status shown for `events` changes. */
export function nextEventChange(events: EventTimer[], now: number): number | undefined {
  const times = events.flatMap((event) => [event.startTime, event.endTime]).filter((time) => time > now);
  return times.length > 0 ? Math.min(...times) : undefined;
}

export function timeUntil(event: EventWithStatus): string {
  if (event.status === "ended") return "Ended";
  return event.status === "active" ? "Active now!" : formatDuration(event.minutesUntil);
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function formatDateTime(date: Date): string {
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}
