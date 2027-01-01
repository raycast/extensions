import { localDate, MONTHS } from "./localDate";
import type { InstalledProfile } from "./profiles";
import type { ProfileScope } from "./events";

/** One installation or removal as MCXTools.log tells it: a wall-clock time without year and time zone. */
export interface LogEntry {
  /** Month to second as written, which keeps event IDs stable. */
  time: string;
  /** The wall-clock time read as if it were UTC, in milliseconds. */
  wall: number;
  action: "installed" | "removed";
  name: string;
  identifier: string;
  uuid: string;
  scope: ProfileScope;
  installSource?: string;
}

export type DatedEntry = LogEntry & { date: Date };

const MARKER = /=== CPF_(Install|Remove)Profile ===/;
const LINE =
  /^((\w{3}) +(\d{1,2}) (\d\d):(\d\d):(\d\d)) .*=== CPF_(Install|Remove)Profile === (.*) \(user: (.*?)\)(?: \(source: '(.*)'\))?\s*$/;
const DAY = 86_400_000;
const QUARTER_HOUR = 15 * 60_000;
const ANCHOR_TOLERANCE = 3000;
const MAX_OFFSET = 14 * 60 * 60_000;
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** February 29 can be eight years apart, as around 2100. */
const MAX_YEARS_BACK = 8;

/** "Name (ID:UUID)". Name and ID may contain parentheses, so the group is matched from its end. */
function splitProfile(text: string): { name: string; identifier: string; uuid: string } | undefined {
  if (!text.endsWith(")")) return undefined;
  let depth = 0;
  for (let index = text.length - 1; index >= 0; index--) {
    if (text[index] === ")") depth++;
    else if (text[index] === "(" && --depth === 0) {
      const inner = text.slice(index + 1, -1);
      const colon = inner.lastIndexOf(":");
      const [identifier, uuid] = [inner.slice(0, colon), inner.slice(colon + 1)];
      if (colon < 0 || !identifier || !uuid) return undefined;
      return { name: text.slice(0, index).trim() || identifier, identifier, uuid };
    }
  }
  return undefined;
}

type Unyeared = Omit<LogEntry, "wall"> & { parts: number[] };

/** The log has no year: it follows backwards from the date the file was last changed. */
function addYears<T extends Unyeared>(entries: T[], modified: Date) {
  let next = Date.UTC(
    modified.getFullYear(),
    modified.getMonth(),
    modified.getDate(),
    modified.getHours(),
    modified.getMinutes(),
    modified.getSeconds(),
  );
  const dated: (Omit<T, "parts"> & { wall: number })[] = [];
  let skipped = 0;
  for (let index = entries.length - 1; index >= 0; index--) {
    const { parts, ...entry } = entries[index];
    const wall = latestWall(parts, next);
    if (wall === undefined) {
      skipped++;
      continue;
    }
    next = wall;
    dated.unshift({ ...entry, wall });
  }
  return { dated, skipped };
}

/** The last time with this month and day that is at most two days after the following entry. */
function latestWall([month, day, hour, minute, second]: number[], next: number): number | undefined {
  const last = new Date(next).getUTCFullYear();
  for (let year = last; year >= last - MAX_YEARS_BACK; year--) {
    const wall = Date.UTC(year, month, day, hour, minute, second);
    // February 29 only exists in some years.
    if (wall <= next + 2 * DAY && new Date(wall).getUTCDate() === day) return wall;
  }
  return undefined;
}

/** Keeps the entries of the computer and of the given user, and counts lines it cannot read. */
export function createProfileLogParser(user: string) {
  const entries: (Unyeared & { user: string })[] = [];
  let unreadable = 0;

  const addLine = (line: string) => {
    if (!MARKER.test(line)) return;
    const match = LINE.exec(line);
    const profile = match && splitProfile(match[8]);
    const month = match ? MONTHS.indexOf(match[2]) : -1;
    const [day, hour, minute, second] = match ? match.slice(3, 7).map(Number) : [];
    if (
      !match ||
      !profile ||
      month < 0 ||
      day < 1 ||
      day > MONTH_DAYS[month] ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      unreadable++;
      return;
    }
    entries.push({
      ...profile,
      time: match[1],
      parts: [month, day, hour, minute, second],
      action: match[7] === "Install" ? "installed" : "removed",
      user: match[9],
      scope: match[9] === "<Computer>" ? "Device" : "User",
      installSource: match[10],
    });
  };

  const finish = (modified: Date) => {
    const { dated, skipped } = addYears(entries, modified);
    return {
      // Other users' entries are dropped only now, as they still help to tell the years.
      entries: dated.flatMap(({ user: owner, ...entry }): LogEntry[] =>
        owner === "<Computer>" || owner === user ? [entry] : [],
      ),
      skipped: unreadable + skipped,
    };
  };

  return { addLine, finish };
}

export const profileKey = (profile: { scope: ProfileScope; identifier: string }) =>
  JSON.stringify([profile.scope, profile.identifier]);

interface Anchor {
  wall: number;
  offset: number;
}

/**
 * Turns wall-clock times into instants. The exact installation dates of installed profiles show in which
 * time zone the log was written around that time; elsewhere the current zone is assumed.
 */
export function dateEntries(entries: LogEntry[], installed: InstalledProfile[]) {
  const latest = new Map<string, LogEntry>();
  for (const entry of entries) {
    if (entry.action === "installed") latest.set(JSON.stringify([profileKey(entry), entry.uuid]), entry);
  }
  const anchors: Anchor[] = [];
  const exact = new Map<LogEntry, Date>();
  for (const profile of installed) {
    const entry = latest.get(JSON.stringify([profileKey(profile), profile.uuid]));
    if (!entry) continue;
    const difference = entry.wall - profile.installDate.getTime();
    const offset = Math.round(difference / QUARTER_HOUR) * QUARTER_HOUR;
    if (Math.abs(difference - offset) > ANCHOR_TOLERANCE || Math.abs(offset) > MAX_OFFSET) continue;
    anchors.push({ wall: entry.wall, offset });
    exact.set(entry, profile.installDate);
  }

  const dated: DatedEntry[] = [];
  let skipped = 0;
  for (const entry of entries) {
    const date = exact.get(entry) ?? fromAnchors(entry.wall, anchors) ?? fromLocalTime(entry.wall);
    if (date) dated.push({ ...entry, date });
    else skipped++;
  }
  return { entries: dated, skipped };
}

function fromAnchors(wall: number, anchors: Anchor[]): Date | undefined {
  let nearest: Anchor | undefined;
  for (const anchor of anchors) {
    if (Math.abs(anchor.wall - wall) > DAY) continue;
    if (!nearest || Math.abs(anchor.wall - wall) < Math.abs(nearest.wall - wall)) nearest = anchor;
  }
  return nearest && new Date(wall - nearest.offset);
}

function fromLocalTime(wall: number): Date | undefined {
  const time = new Date(wall);
  const minute = localDate(
    time.getUTCFullYear(),
    time.getUTCMonth(),
    time.getUTCDate(),
    time.getUTCHours(),
    time.getUTCMinutes(),
  );
  return minute && new Date(minute.getTime() + time.getUTCSeconds() * 1000);
}
