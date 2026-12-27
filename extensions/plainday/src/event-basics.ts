// Dates, times and RSVPs, for events.ts and next-up.ts. No Raycast APIs in this file: the tests run it in
// plain Node. Import these from events.ts, unless the file has to stay free of Raycast too.
import type { CalEvent } from "./events";
import { formatDate } from "./text";

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function sameDay(a: Date, b: Date): boolean {
  return dayKey(a) === dayKey(b);
}

const TIME_FMT: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

export function formatTime(d: Date): string {
  return formatDate(d, TIME_FMT);
}

export function isDeclined(e: CalEvent): boolean {
  return e.myStatus === "declined" || e.status === "canceled";
}
