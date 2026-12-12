import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** One hour entry (booking) in Busy. Times are UTC ISO strings. */
export interface BookingEntry {
  id: string;
  userId: string;
  start: string;
  stop: string;
  minutes: number;
  projectId?: string;
  description?: string;
}

/** One user's day in the Busy planner. */
export interface DayCapacity {
  capacityHours: number;
  bookedHours: number;
  /** Annual leave, or a holiday that takes the whole day. */
  onLeave: boolean;
  /** Start of the working day, "09:00:00". */
  dayStart?: string;
  dayLengthHours?: number;
}

/** Today's bookings for one office (Busy workspace). */
export interface OfficeBookings {
  fetchedAt: string;
  /** Set when the last fetch failed. The data is then from the fetch before. */
  error?: string;
  /** You cannot see other people's bookings here, so "not booked" means nothing. */
  othersHidden: boolean;
  entries: BookingEntry[];
  /** Your own bookings, fetched separately so they work without access to others. */
  mine: BookingEntry[];
  /** User ID → planner day. */
  capacity: Record<string, DayCapacity>;
  /** Project ID → name. */
  projects: Record<string, string>;
}

export interface BookingsFile {
  /** Local date the bookings are for, YYYY-MM-DD. */
  date: string;
  /** The Busy account (Firebase user) the bookings were fetched with. */
  accountId?: string;
  fetchedAt: string;
  /** Workspace ID → bookings. */
  offices: Record<string, OfficeBookings>;
}

/** YYYY-MM-DD in local time. */
export function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The day after a YYYY-MM-DD date. */
export function nextDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The saved bookings when they are for `today`; otherwise (missing, corrupt, old) undefined. */
export function readBookings(file: string, today: string): BookingsFile | undefined {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf-8")) as BookingsFile;
    if (!parsed || parsed.date !== today || typeof parsed.offices !== "object" || parsed.offices === null) {
      return undefined;
    }
    return parsed;
  } catch {
    return undefined;
  }
}

/** Bookings older than this mean the background refresh is not keeping them fresh. */
export const STALE_BOOKINGS_MS = 2 * 60 * 60_000;

/**
 * True when `officeId` has no bookings for today in `file` (already read for today), or
 * they were fetched more than `maxAgeMs` before `now`.
 */
export function officeBookingsStale(
  file: BookingsFile | undefined,
  officeId: string,
  now: number,
  maxAgeMs = STALE_BOOKINGS_MS,
): boolean {
  const office = file?.offices[officeId];
  if (!office) return true;
  const at = Date.parse(office.fetchedAt);
  return !Number.isFinite(at) || now - at > maxAgeMs;
}

/**
 * True when every office in `officeIds` was fetched without error within `maxAgeMs` before
 * `now`: a refresh that just finished. No offices at all is never fresh.
 */
export function allOfficesFresh(
  file: BookingsFile | undefined,
  officeIds: string[],
  now: number,
  maxAgeMs: number,
): boolean {
  return (
    officeIds.length > 0 &&
    officeIds.every((id) => !file?.offices[id]?.error && !officeBookingsStale(file, id, now, maxAgeMs))
  );
}

let tmpCounter = 0;

/** Writes the whole file at once, so a reader never sees half of it. */
export function writeBookings(file: string, data: BookingsFile): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`;
  writeFileSync(tmp, JSON.stringify(data), "utf-8");
  renameSync(tmp, file);
}

/**
 * A copy of `existing` (or a new file when it is for another day or another account) with
 * one office replaced.
 */
export function putOffice(
  existing: BookingsFile | undefined,
  today: string,
  officeId: string,
  update: (previous: OfficeBookings | undefined) => OfficeBookings,
  now: string,
  accountId?: string,
): BookingsFile {
  const sameAccount = !accountId || !existing?.accountId || existing.accountId === accountId;
  const offices = existing?.date === today && sameAccount ? { ...existing.offices } : {};
  offices[officeId] = update(offices[officeId]);
  return { date: today, accountId: accountId ?? existing?.accountId, fetchedAt: now, offices };
}

/** `file` when it was fetched with `accountId`, the account you are logged in as. */
export function forAccount(file: BookingsFile | undefined, accountId: string | undefined): BookingsFile | undefined {
  return file && accountId && file.accountId === accountId ? file : undefined;
}

/**
 * True when Busy only shows you your own bookings in an office: it says so, or (when it
 * does not say) every entry it returned is yours. No entries at all proves nothing, so
 * that is not hidden. When Busy says you may see others, a quiet day of only your own
 * bookings is not hidden either.
 */
export function detectOthersHidden(entries: { userId: string }[], myUserId: string, canViewOthers?: boolean): boolean {
  if (canViewOthers === false) return true;
  if (canViewOthers === true) return false;
  return entries.length > 0 && entries.every((e) => e.userId === myUserId);
}

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw => typeof value === "object" && value !== null;
const idOf = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : undefined);
const numberOf = (value: unknown) => {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** Hour entries from Busy. Entries without start and stop cannot be placed in the day and are dropped. */
export function parseEntries(raw: unknown): BookingEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: BookingEntry[] = [];
  for (const e of raw) {
    if (!isRecord(e)) continue;
    const id = idOf(e.id);
    const userId = idOf(e.userId);
    if (!id || !userId || typeof e.startTime !== "string" || typeof e.stopTime !== "string") continue;
    entries.push({
      id,
      userId,
      start: e.startTime,
      stop: e.stopTime,
      minutes: numberOf(e.totalMinutes) ?? 0,
      projectId: idOf(e.projectId),
      description: typeof e.description === "string" && e.description ? e.description : undefined,
    });
  }
  return entries;
}

/** Planner rows (`groupBy=users`) → user ID → that user's `date`. */
export function parsePlanner(raw: unknown, date: string): Record<string, DayCapacity> {
  const result: Record<string, DayCapacity> = {};
  const rows = isRecord(raw) && Array.isArray(raw.rows) ? raw.rows : [];
  for (const row of rows) {
    if (!isRecord(row) || !Array.isArray(row.items)) continue;
    const userId = idOf(isRecord(row.user) ? row.user.id : undefined);
    const item = row.items.find((i): i is Raw => isRecord(i) && String(i.date).slice(0, 10) === date);
    if (!userId || !item) continue;
    const holiday = isRecord(item.holiday) ? item.holiday : undefined;
    const holidayOff = holiday !== undefined && (numberOf(holiday.capacityMultiplier) ?? 0) === 0;
    result[userId] = {
      capacityHours: numberOf(item.capacity) ?? 0,
      bookedHours: numberOf(item.totalHours) ?? 0,
      onLeave: item.containsAnnualLeave === true || holidayOff,
      dayStart: typeof item.dayStart === "string" ? item.dayStart : undefined,
      dayLengthHours: numberOf(item.dayLength),
    };
  }
  return result;
}

/** Projects from Busy → project ID → name. */
export function parseProjects(raw: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!Array.isArray(raw)) return result;
  for (const p of raw) {
    if (!isRecord(p)) continue;
    const id = idOf(p.id);
    if (id && typeof p.name === "string") result[id] = p.name;
  }
  return result;
}
