import { summarizeMyDay } from "./bookings-logic.ts";
import type { BookingsFile } from "./bookings-store.ts";

/** The card is marked stale when the saved bookings are older than this. */
export const WIDGET_STALE_MS = 60 * 60_000;

/** Your own day merged across offices: your entries, your capacity and the project names. */
export function myDay(file: BookingsFile, offices: { id: string; myUserId: string }[], now: Date) {
  const entries = [];
  const caps = [];
  const projects: Record<string, string> = {};
  for (const office of offices) {
    const o = file.offices[office.id];
    if (!o) continue;
    entries.push(...o.mine);
    const cap = o.capacity[office.myUserId];
    if (cap) caps.push(cap);
    Object.assign(projects, o.projects);
  }
  const fetchedMs = Date.parse(file.fetchedAt);
  return {
    ...summarizeMyDay(entries, caps, now, projects),
    stale: !Number.isFinite(fetchedMs) || now.getTime() - fetchedMs > WIDGET_STALE_MS,
  };
}
