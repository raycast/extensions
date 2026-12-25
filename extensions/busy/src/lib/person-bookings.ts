import { type PersonStatus, type TimelineItem, dayTimeline, personStatus, summarizeMyDay } from "./bookings-logic.ts";
import type { BookingsFile, OfficeBookings } from "./bookings-store.ts";

/** Bookings older than this say nothing about now: the background refresh is not running. */
export const STALE_MS = 2 * 60 * 60_000;

/** What we know about one person's day in one office. Only `ok` gives a row status. */
export type PersonBookings =
  | { kind: "missing" }
  | { kind: "error" }
  | { kind: "stale"; since: string }
  | { kind: "hidden" }
  | {
      kind: "ok";
      status: PersonStatus;
      timeline: TimelineItem[];
      bookedHours: number;
      /** Undefined when the planner gave no day for this person. */
      capacityHours?: number;
      updated: string;
      /** The last fetch failed; this is data from the fetch before. */
      failed: boolean;
    };

/** HH:MM, 24 h, local time. */
export function clockTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const hasData = (o: OfficeBookings) => o.entries.length > 0 || o.mine.length > 0 || Object.keys(o.capacity).length > 0;

/**
 * Today's bookings for the person behind `membership`, from the saved file.
 * You (`isMe`) are read from your own entries, which work without access to others.
 */
export function personBookings(
  file: BookingsFile | undefined,
  membership: { officeId: string; userId: string },
  isMe: boolean,
  now: Date,
): PersonBookings {
  const office = file?.offices[membership.officeId];
  if (!office) return { kind: "missing" };
  if (office.error && !hasData(office)) return { kind: "error" };
  const fetchedMs = Date.parse(office.fetchedAt);
  if (!Number.isFinite(fetchedMs) || now.getTime() - fetchedMs > STALE_MS) {
    return { kind: "stale", since: clockTime(office.fetchedAt) };
  }
  if (office.othersHidden && !isMe) return { kind: "hidden" };

  const entries = (isMe ? office.mine : office.entries).filter((e) => e.userId === membership.userId);
  const cap = office.capacity[membership.userId];
  const day = summarizeMyDay(entries, cap ? [cap] : [], now, office.projects);
  return {
    kind: "ok",
    status: personStatus(entries, cap, now, office.projects),
    timeline: dayTimeline(entries, office.projects, now),
    bookedHours: day.bookedHours,
    capacityHours: cap ? cap.capacityHours : undefined,
    updated: clockTime(office.fetchedAt),
    failed: !!office.error,
  };
}

/** The row status, or `none` whenever the data cannot tell. */
export function statusOf(bookings: PersonBookings): PersonStatus {
  return bookings.kind === "ok" ? bookings.status : { kind: "none" };
}
