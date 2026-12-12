import { summarizeMyDay } from "./bookings-logic.ts";
import type { BookingsFile } from "./bookings-store.ts";

/** The card is marked stale when the saved bookings are older than this. */
export const WIDGET_STALE_MS = 60 * 60_000;

/**
 * Your own day merged across offices: your entries, your capacity and the project names.
 * Freshness is judged per office: an office that is missing, failed its last fetch or was
 * fetched too long ago makes the day stale. Offices that were never fetched add nothing.
 */
export function myDay(file: BookingsFile, offices: { id: string; myUserId: string }[], now: Date) {
  const entries = [];
  const caps = [];
  const projects: Record<string, string> = {};
  const failed: string[] = [];
  let missing = 0;
  let oldest: number | undefined;
  for (const office of offices) {
    const o = file.offices[office.id];
    if (!o) {
      missing++;
      continue;
    }
    if (o.error) failed.push(office.id);
    const fetchedMs = Date.parse(o.fetchedAt);
    if (!Number.isFinite(fetchedMs)) continue;
    oldest = oldest === undefined ? fetchedMs : Math.min(oldest, fetchedMs);
    entries.push(...o.mine);
    const cap = o.capacity[office.myUserId];
    if (cap) caps.push(cap);
    Object.assign(projects, o.projects);
  }
  return {
    ...summarizeMyDay(entries, caps, now, projects),
    /** No office has ever been fetched today: there is nothing to show. */
    noData: oldest === undefined,
    /** IDs of offices whose last fetch failed. */
    failed,
    /** When the oldest office shown was fetched. */
    fetchedAt: oldest === undefined ? undefined : new Date(oldest).toISOString(),
    stale: oldest === undefined || missing > 0 || failed.length > 0 || now.getTime() - oldest > WIDGET_STALE_MS,
  };
}
