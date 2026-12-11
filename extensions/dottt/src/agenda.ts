// Reader for Dottt's agenda.json export (Dottt 0.14.0+).
// Format: docs/agenda-json.md in the dottt repo.
//
// No Raycast imports here so the selection logic can be tested with plain
// `node --test` (see test/).

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const AGENDA_PATH = join(homedir(), "Library", "Application Support", "Dottt", "agenda.json");

/**
 * Fake agenda written by `npm run demo` for previewing the widget. Only read
 * by development builds, and ignored once older than DEMO_TTL_MS.
 */
export const DEMO_PATH = join(homedir(), "Library", "Application Support", "Dottt", "agenda.demo.json");
export const DEMO_TTL_MS = 2 * 60 * 60 * 1000;

export const SUPPORTED_SCHEMA = 1;

/** Data older than this is flagged as possibly out of date. */
export const STALE_AFTER_SECONDS = 30 * 60;

export type AgendaEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  startEpoch: number;
  endEpoch: number;
  allDay: boolean;
  declined: boolean;
  color: string | null;
  calendar: { id: string; name: string } | null;
  location: string | null;
  join?: {
    url: string;
    provider: "meet" | "zoom" | "teams" | "webex" | null;
    dotttUrl: string;
    autoJoin: boolean;
  } | null;
};

export type Agenda = {
  schema: number;
  app: { version: string };
  generatedAt: string;
  syncedAt: string | null;
  syncedAtEpoch: number | null;
  timeZone: string;
  events: AgendaEvent[];
};

export type LoadResult =
  | { status: "ok"; agenda: Agenda }
  /** No file: Dottt isn't installed, is older than 0.14.0, or never synced. */
  | { status: "missing" }
  /** Written by a Dottt with a newer, incompatible format. */
  | { status: "unsupported"; schema: unknown }
  | { status: "error"; message: string };

export async function loadAgenda(path = AGENDA_PATH): Promise<LoadResult> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { status: "missing" };
    return { status: "error", message: String(error) };
  }

  try {
    const data = JSON.parse(raw) as Partial<Agenda>;
    if (data.schema !== SUPPORTED_SCHEMA) return { status: "unsupported", schema: data.schema };
    return { status: "ok", agenda: { ...data, events: data.events ?? [] } as Agenda };
  } catch (error) {
    return { status: "error", message: `Couldn't parse agenda.json: ${String(error)}` };
  }
}

/** Unix seconds */
export function nowEpoch(): number {
  return Date.now() / 1000;
}

function endOfDayEpoch(nowSeconds: number): number {
  const d = new Date(nowSeconds * 1000);
  d.setHours(24, 0, 0, 0);
  return d.getTime() / 1000;
}

/** The events Dottt's menu bar counts down to: timed and not declined. */
function isCountable(e: AgendaEvent): boolean {
  return !e.allDay && !e.declined;
}

/**
 * Today's remaining meetings: in progress first (they start earliest), then
 * upcoming, in start order. Ends at local midnight.
 */
export function remainingToday(agenda: Agenda, nowSeconds = nowEpoch()): AgendaEvent[] {
  const midnight = endOfDayEpoch(nowSeconds);
  return agenda.events
    .filter(isCountable)
    .filter((e) => e.endEpoch > nowSeconds && e.startEpoch < midnight)
    .sort((a, b) => a.startEpoch - b.startEpoch || a.endEpoch - b.endEpoch);
}

/** First meeting after today, for the "nothing left today" message. */
export function nextAfterToday(agenda: Agenda, nowSeconds = nowEpoch()): AgendaEvent | undefined {
  const midnight = endOfDayEpoch(nowSeconds);
  return agenda.events
    .filter(isCountable)
    .filter((e) => e.startEpoch >= midnight)
    .sort((a, b) => a.startEpoch - b.startEpoch)[0];
}

export function isStale(agenda: Agenda, nowSeconds = nowEpoch()): boolean {
  return agenda.syncedAtEpoch == null || nowSeconds - agenda.syncedAtEpoch > STALE_AFTER_SECONDS;
}

/** "45m", "1h", "1h 20m". Rounds up so "in 1m" never shows as "in 0m". */
export function formatDuration(seconds: number): string {
  const totalMinutes = Math.max(1, Math.ceil(seconds / 60));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h && m) return `${h}h ${m}m`;
  return h ? `${h}h` : `${m}m`;
}

/** "in 35m" before it starts, "12m left" while it runs. */
export function relativeLabel(e: AgendaEvent, nowSeconds = nowEpoch()): string {
  if (e.startEpoch > nowSeconds) return `in ${formatDuration(e.startEpoch - nowSeconds)}`;
  return `${formatDuration(e.endEpoch - nowSeconds)} left`;
}

export function isInProgress(e: AgendaEvent, nowSeconds = nowEpoch()): boolean {
  return e.startEpoch <= nowSeconds && nowSeconds < e.endEpoch;
}

/** How early before its start a meeting counts as joinable. */
export const JOIN_EARLY_SECONDS = 5 * 60;

/** Has a meeting link and is running, or starts within JOIN_EARLY_SECONDS. */
export function isJoinable(e: AgendaEvent, nowSeconds = nowEpoch()): boolean {
  return Boolean(e.join) && e.startEpoch - nowSeconds <= JOIN_EARLY_SECONDS && nowSeconds < e.endEpoch;
}

/**
 * The meeting Enter on the card should join. Like Dottt's menu bar, a meeting
 * about to start beats the one already running (back-to-back meetings);
 * otherwise the most recently started running meeting.
 */
export function primaryJoin(events: AgendaEvent[], nowSeconds = nowEpoch()): AgendaEvent | undefined {
  const joinable = events.filter((e) => isJoinable(e, nowSeconds));
  const upcoming = joinable.filter((e) => e.startEpoch > nowSeconds).sort((a, b) => a.startEpoch - b.startEpoch)[0];
  if (upcoming) return upcoming;
  return joinable.sort((a, b) => b.startEpoch - a.startEpoch)[0];
}

export type Page<T> = {
  items: T[];
  /** Zero-based, clamped to the pages that exist */
  index: number;
  count: number;
  /** Items on later pages */
  remaining: number;
};

/**
 * Slice `items` into pages of `size`; an out-of-range page clamps to the last
 * one. The last page is always full (it shows the final `size` items, so it
 * can repeat some from the page before), which keeps the card's height and
 * its column of page dots the same on every page.
 */
export function paginate<T>(items: T[], page: number, size: number): Page<T> {
  const count = Math.max(1, Math.ceil(items.length / size));
  const index = Math.min(Math.max(0, page), count - 1);
  const start = Math.min(index * size, Math.max(0, items.length - size));
  const pageItems = items.slice(start, start + size);
  return {
    items: pageItems,
    index,
    count,
    remaining: items.length - start - pageItems.length,
  };
}

export const MAX_PAGE_DOTS = 3;

/**
 * The page indicator: how many dots and which one is solid, or undefined when
 * everything fits on one page. Past MAX_PAGE_DOTS pages the dots work like a
 * scrollbar: first page top, last page bottom, any page in between middle.
 */
export function pageDots(page: Page<unknown>): { dots: number; current: number } | undefined {
  if (page.count <= 1) return undefined;
  const dots = Math.min(page.count, MAX_PAGE_DOTS);
  const current =
    page.count <= MAX_PAGE_DOTS
      ? page.index
      : page.index === 0
        ? 0
        : page.index === page.count - 1
          ? dots - 1
          : Math.floor(dots / 2);
  return { dots, current };
}

/** Seconds until the next start or end among these events; drives re-renders. */
export function secondsUntilNextChange(events: AgendaEvent[], nowSeconds = nowEpoch()): number | undefined {
  const upcoming = events
    .flatMap((e) => [e.startEpoch - JOIN_EARLY_SECONDS, e.startEpoch, e.endEpoch])
    .filter((t) => t > nowSeconds)
    .sort((a, b) => a - b);
  return upcoming.length ? upcoming[0] - nowSeconds : undefined;
}
