import type { BookingEntry, DayCapacity } from "./bookings-store.ts";

export type PersonStatus =
  | { kind: "booked"; entry: BookingEntry; label: string; until: string }
  | { kind: "notBooked" }
  | { kind: "onLeave" }
  | { kind: "none" };

export interface TimelineItem {
  time: string;
  label: string;
  detail?: string;
  isNow: boolean;
}

/** HH:MM, 24 h, local time. */
function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function isActive(e: BookingEntry, nowMs: number): boolean {
  return Date.parse(e.start) <= nowMs && nowMs < Date.parse(e.stop);
}

/** Project name, else description, else "Booked". */
export function entryLabel(e: BookingEntry, projects: Record<string, string>): string {
  return (e.projectId && projects[e.projectId]) || e.description || "Booked";
}

/** Is `now` inside the working window of the capacity's day? */
function inWorkingHours(cap: DayCapacity, now: Date): boolean {
  if (!(cap.capacityHours > 0)) return false;
  const [h = 8, m = 0, s = 0] = (cap.dayStart ?? "08:00:00").split(":").map(Number);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, s);
  const lengthMs = (cap.dayLengthHours ?? 8) * 3_600_000;
  return start.getTime() <= now.getTime() && now.getTime() < start.getTime() + lengthMs;
}

export function personStatus(
  entries: BookingEntry[],
  cap: DayCapacity | undefined,
  now: Date,
  projects: Record<string, string>,
): PersonStatus {
  if (cap?.onLeave) return { kind: "onLeave" };
  const nowMs = now.getTime();
  const current = entries
    .filter((e) => isActive(e, nowMs))
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start))[0];
  if (current) {
    return {
      kind: "booked",
      entry: current,
      label: entryLabel(current, projects),
      until: hhmm(new Date(current.stop)),
    };
  }
  if (cap && inWorkingHours(cap, now)) return { kind: "notBooked" };
  return { kind: "none" };
}

export function dayTimeline(
  entries: BookingEntry[],
  projects: Record<string, string>,
  now: Date = new Date(),
): TimelineItem[] {
  const nowMs = now.getTime();
  return [...entries]
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map((e) => {
      const label = entryLabel(e, projects);
      const isProject = !!e.projectId && label === projects[e.projectId];
      return {
        time: `${hhmm(new Date(e.start))}–${hhmm(new Date(e.stop))}`,
        label,
        ...(isProject && e.description ? { detail: e.description } : {}),
        isNow: isActive(e, nowMs),
      };
    });
}

export function summarizeMyDay(
  entries: BookingEntry[],
  caps: DayCapacity[],
  now: Date,
  projects: Record<string, string>,
): {
  now?: { label: string; until: string };
  next?: { label: string; at: string };
  bookedHours: number;
  capacityHours: number;
} {
  const nowMs = now.getTime();
  const current = entries
    .filter((e) => isActive(e, nowMs))
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start))[0];
  const next = entries
    .filter((e) => Date.parse(e.start) > nowMs)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  const minutes = entries.reduce((sum, e) => sum + e.minutes, 0);
  return {
    ...(current ? { now: { label: entryLabel(current, projects), until: hhmm(new Date(current.stop)) } } : {}),
    ...(next ? { next: { label: entryLabel(next, projects), at: hhmm(new Date(next.start)) } } : {}),
    bookedHours: Math.round((minutes / 60) * 10) / 10,
    capacityHours: caps.reduce((max, c) => Math.max(max, c.capacityHours), 0),
  };
}
