import type { SimplifiedJourney } from "sncf-api-wrapper";
import type { FollowedTrain, Journey } from "../types";
import { isInvalidKey } from "./errors.ts";

export type Section = SimplifiedJourney["sections"][number];
export type Train = { journey: SimplifiedJourney; cancelled: boolean };
export type TrainStatus = { kind: "cancelled" | "delayed" | "onTime" | "scheduled"; delayMinutes: number };
// A plain object, not an Error: useCachedPromise stores data as JSON, which drops Error.message
export type OccurrenceError = { message: string; status?: number; id?: string };
// train undefined = not running that day, or the lookup failed with `error`
export type FollowedOccurrence = { followed: FollowedTrain; day: Date; train?: Train; error?: OccurrenceError };

const HOUR = 3600_000;

const pad = (n: number) => String(n).padStart(2, "0");

export const HOUR_OPTIONS: string[] = Array.from({ length: 19 }, (_, i) => `${pad(i + 5)}:00`);

export function firstSection(journey: SimplifiedJourney): Section | undefined {
  return journey.sections[0];
}

export function baseDeparture(journey: SimplifiedJourney): Date {
  const first = firstSection(journey);
  return first?.baseDepartureTime ?? first?.departureTime ?? journey.departureTime;
}

export function departureClock(journey: SimplifiedJourney): string {
  return formatClock(baseDeparture(journey));
}

export function realDeparture(journey: SimplifiedJourney): Date {
  return firstSection(journey)?.departureTime ?? journey.departureTime;
}

export function trainStatus(train: Train): TrainStatus {
  if (train.cancelled) return { kind: "cancelled", delayMinutes: 0 };
  const first = firstSection(train.journey);
  if (!first?.realtime) return { kind: "scheduled", delayMinutes: 0 };
  const delay = first.departureDelayMinutes ?? 0;
  return delay > 0 ? { kind: "delayed", delayMinutes: delay } : { kind: "onTime", delayMinutes: 0 };
}

export function statusLabel(status: TrainStatus): string {
  switch (status.kind) {
    case "cancelled":
      return "Cancelled";
    case "delayed":
      return `+${status.delayMinutes} min`;
    case "onTime":
      return "On time";
    case "scheduled":
      return "Scheduled";
  }
}

export function formatClock(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function formatTime(date: Date, now: Date): string {
  if (sameDay(date, now)) return formatClock(date);
  const day = date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return `${day} ${formatClock(date)}`;
}

export function formatRelative(date: Date, now: Date): string {
  const minutes = Math.floor((date.getTime() - now.getTime()) / 60000);
  if (date < now) return "departed";
  if (minutes < 1) return "now";
  if (minutes < 60) return `in ${minutes} min`;
  if (sameDay(date, now)) return `in ${Math.floor(minutes / 60)}h${pad(minutes % 60)}`;
  if (sameDay(date, addDays(now, 1))) return `tomorrow ${formatClock(date)}`;
  return formatTime(date, now);
}

export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h${pad(minutes % 60)}`;
}

export function apiDatetime(date: Date): string {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  return `${day}T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

// ponytail: assumes the Mac runs on Paris time, like the wrapper's isoDateTimeToDate
export function dateAt(clock: string, day: Date): Date {
  const [hours, minutes] = clock.split(":").map(Number);
  const date = new Date(day);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

// A chosen hour already over means tomorrow; the current hour means from now
export function requestDate(choice: string, now: Date): Date {
  if (choice === "now") return now;
  const today = dateAt(choice, now);
  if (today.getTime() + HOUR <= now.getTime()) return dateAt(choice, addDays(now, 1));
  return today < now ? now : today;
}

export function sameJourney(a: Journey, b: Journey): boolean {
  return a.departure.code === b.departure.code && a.arrival.code === b.arrival.code;
}

// Dated, so tomorrow's run of the same train never stands in for today's
const trainKey = (journey: SimplifiedJourney) =>
  `${firstSection(journey)?.train?.number}@${baseDeparture(journey).getTime()}`;

const noService = (journey: SimplifiedJourney) =>
  journey.sections.some((s) => (s.disruptions ?? []).some((d) => d.severity?.effect === "NO_SERVICE"));

// A train missing from the realtime answer is cancelled only when SNCF says so (NO_SERVICE) or nothing runs at all:
// being missing alone can also mean delayed past the end of the realtime answer
export function mergeCancelled(realtime: SimplifiedJourney[], base: SimplifiedJourney[]): Train[] {
  const realtimeKeys = new Set(realtime.map(trainKey));
  const cancelled = base.filter((j) => !realtimeKeys.has(trainKey(j)) && (realtime.length === 0 || noService(j)));
  return [
    ...realtime.map((journey) => ({ journey, cancelled: false })),
    ...cancelled.map((journey) => ({ journey, cancelled: true })),
  ].sort((a, b) => baseDeparture(a.journey).getTime() - baseDeparture(b.journey).getTime());
}

export function occurrenceDeparture(o: FollowedOccurrence): Date {
  return o.train ? realDeparture(o.train.journey) : dateAt(o.followed.departureTime, o.day);
}

// `search` returns the trains of the followed journey from a given time
export async function nextOccurrence(
  followed: FollowedTrain,
  now: Date,
  search: (from: Date) => Promise<Train[]>,
): Promise<FollowedOccurrence> {
  const today = dateAt("00:00", now);
  for (const day of [today, addDays(today, 1)]) {
    const at = dateAt(followed.departureTime, day);
    // ponytail: a followed train more than 2h past its time today is looked up tomorrow
    if (day === today && at.getTime() < now.getTime() - 2 * HOUR) continue;
    const train = (await search(at)).find((t) => baseDeparture(t.journey).getTime() === at.getTime());
    if (train && (train.cancelled || realDeparture(train.journey) >= now)) return { followed, day, train };
    if (!train && at >= now) return { followed, day };
  }
  return { followed, day: addDays(today, 1) };
}

// One failing journey keeps the others; only an invalid key fails them all
export async function followedOccurrences(
  followed: FollowedTrain[],
  now: Date,
  search: (followed: FollowedTrain, from: Date) => Promise<Train[]>,
): Promise<FollowedOccurrence[]> {
  const results = await Promise.allSettled(followed.map((f) => nextOccurrence(f, now, (at) => search(f, at))));
  const occurrences = results.map((result, i): FollowedOccurrence => {
    if (result.status === "fulfilled") return result.value;
    if (isInvalidKey(result.reason)) throw result.reason;
    const { message, status, id } = (result.reason ?? {}) as Partial<OccurrenceError>;
    return { followed: followed[i], day: now, error: { message: message ?? String(result.reason), status, id } };
  });
  return occurrences.sort((a, b) => occurrenceDeparture(a).getTime() - occurrenceDeparture(b).getTime());
}
