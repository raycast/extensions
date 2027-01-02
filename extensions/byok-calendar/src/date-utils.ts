import { CalendarInfo, CalendarSelectionResult } from "./types";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function getLocalTimezoneOffset(date: Date = new Date()): string {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const absMin = Math.abs(offsetMin);
  const hours = Math.floor(absMin / 60);
  const mins = absMin % 60;
  return `${sign}${pad2(hours)}:${pad2(mins)}`;
}

export function formatLocalISO(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mi = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}${getLocalTimezoneOffset(date)}`;
}

export function formatLocalDateOnly(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  return `${yyyy}-${mm}-${dd}`;
}

function buildValidLocalDate(year: number, month: number, day: number): Date | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const date = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function parseStrictDateOnly(value: string): Date | null {
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return buildValidLocalDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

function normalizeIsoOffset(tz: string): string | null {
  if (tz === "Z") return "Z";
  const match = tz.match(/^([+-])(\d{2}):?(\d{2})$/);
  if (!match) return null;
  const hh = Number(match[2]);
  const mm = Number(match[3]);
  if (hh > 23 || mm > 59) return null;
  return `${match[1]}${match[2]}:${match[3]}`;
}

export function parseStrictDateInput(value: string, isAllDay: boolean): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (isAllDay) {
    const exactDay = parseStrictDateOnly(trimmed);
    if (exactDay) return exactDay;
    // Allow full valid ISO timestamps for all-day compatibility, but reject trailing garbage
    const strictTimestamp = parseStrictDateInput(trimmed, false);
    if (!strictTimestamp) return null;
    return buildValidLocalDate(
      strictTimestamp.getFullYear(),
      strictTimestamp.getMonth() + 1,
      strictTimestamp.getDate(),
    );
  }

  // Timed event: require YYYY-MM-DD followed by time component
  const dtMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/,
  );
  if (!dtMatch) return null;

  const year = Number(dtMatch[1]);
  const month = Number(dtMatch[2]);
  const day = Number(dtMatch[3]);
  const hour = Number(dtMatch[4]);
  const minute = Number(dtMatch[5]);
  const second = dtMatch[6] !== undefined ? Number(dtMatch[6]) : 0;
  const tz = dtMatch[7];

  // Validate calendar date does not silently roll over (e.g. 2027-02-30 -> March 2)
  if (!buildValidLocalDate(year, month, day)) {
    return null;
  }
  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  if (tz) {
    const normalizedOffset = normalizeIsoOffset(tz);
    if (!normalizedOffset) return null;
    const basePart = trimmed.slice(0, trimmed.length - tz.length).replace(" ", "T");
    const parsed = new Date(`${basePart}${normalizedOffset}`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const localDate = new Date(year, month - 1, day, hour, minute, second, 0);
  // Reject DST spring-forward gap times that silently shift to the next hour
  if (
    Number.isNaN(localDate.getTime()) ||
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day ||
    localDate.getHours() !== hour ||
    localDate.getMinutes() !== minute ||
    localDate.getSeconds() !== second
  ) {
    return null;
  }
  return localDate;
}

/**
 * Reinterprets a local timed ISO string when an LLM mistakenly copied `now`'s
 * timezone offset onto a future date across a DST boundary (with no foreign
 * sourceTimezone). Genuine foreign-timezone conversions are left untouched.
 */
export function parseStrictLocalOrOffsetDate(
  value: string,
  isAllDay: boolean,
  hasForeignTimezone: boolean,
  now: Date = new Date(),
): Date | null {
  const strict = parseStrictDateInput(value, isAllDay);
  if (!strict || isAllDay || hasForeignTimezone) {
    return strict;
  }

  const trimmed = value.trim();
  const dtMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?([+-]\d{2}:?\d{2})$/,
  );
  if (!dtMatch) {
    return strict;
  }

  const explicitOffset = normalizeIsoOffset(dtMatch[7]);
  if (!explicitOffset) {
    return strict;
  }

  const year = Number(dtMatch[1]);
  const month = Number(dtMatch[2]);
  const day = Number(dtMatch[3]);
  const hour = Number(dtMatch[4]);
  const minute = Number(dtMatch[5]);
  const second = dtMatch[6] !== undefined ? Number(dtMatch[6]) : 0;

  const localWall = new Date(year, month - 1, day, hour, minute, second, 0);
  const wallMatches =
    !Number.isNaN(localWall.getTime()) &&
    localWall.getFullYear() === year &&
    localWall.getMonth() === month - 1 &&
    localWall.getDate() === day &&
    localWall.getHours() === hour &&
    localWall.getMinutes() === minute &&
    localWall.getSeconds() === second;
  if (!wallMatches) {
    return strict;
  }

  const nowOffset = getLocalTimezoneOffset(now);
  const targetOffset = getLocalTimezoneOffset(localWall);
  if (explicitOffset === nowOffset && explicitOffset !== targetOffset) {
    return localWall;
  }
  return strict;
}

function moveLocalWallDate(date: Date, targetYear: number, targetMonthZero: number, targetDay: number): Date {
  // Constructing with local wall components advances any spring-forward gap to the next valid local instant.
  return new Date(
    targetYear,
    targetMonthZero,
    targetDay,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );
}

/**
 * Shifts an event range by whole calendar days without DST duration collapse.
 * Timed events move their start wall-clock once and preserve exact elapsed duration.
 * All-day events shift both endpoints in calendar-day units.
 */
export function shiftEventRangeByDays(
  startDate: Date,
  endDate: Date,
  deltaDays: number,
  isAllDay: boolean,
): { startDate: Date; endDate: Date } {
  if (isAllDay) {
    const nextStart = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + deltaDays,
      0,
      0,
      0,
      0,
    );
    const nextEnd = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() + deltaDays, 0, 0, 0, 0);
    return {
      startDate: nextStart,
      endDate: nextEnd.getTime() < nextStart.getTime() ? new Date(nextStart.getTime()) : nextEnd,
    };
  }

  const durationMs = Math.max(60_000, endDate.getTime() - startDate.getTime());
  const nextStart = moveLocalWallDate(
    startDate,
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate() + deltaDays,
  );
  const nextEnd = new Date(nextStart.getTime() + durationMs);
  return { startDate: nextStart, endDate: nextEnd };
}

/**
 * Snaps an event's start date to a YYYY-MM-DD key while preserving exact timed duration
 * (DST-safe) or inclusive all-day calendar span.
 */
export function snapEventRangeToDateKey(
  startDate: Date,
  endDate: Date,
  targetDateKey: string,
  isAllDay: boolean,
): { startDate: Date; endDate: Date } | null {
  const targetDay = parseStrictDateOnly(targetDateKey);
  if (!targetDay) return null;

  if (isAllDay) {
    const startUtc = Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const endUtc = Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
    const spanDays = Math.max(0, Math.round((endUtc - startUtc) / 86_400_000));
    const nextStart = new Date(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate(), 0, 0, 0, 0);
    const nextEnd = new Date(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate() + spanDays, 0, 0, 0, 0);
    return { startDate: nextStart, endDate: nextEnd };
  }

  const durationMs = Math.max(60_000, endDate.getTime() - startDate.getTime());
  const nextStart = moveLocalWallDate(startDate, targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate());
  const nextEnd = new Date(nextStart.getTime() + durationMs);
  return { startDate: nextStart, endDate: nextEnd };
}

export function parseDateInput(value: string, isAllDay: boolean): Date {
  const strict = parseStrictDateInput(value, isAllDay);
  if (strict) return strict;
  const fallback = new Date(value);
  return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
}

export function formatEventSummary(startDate: Date, endDate: Date, isAllDay: boolean): string {
  const dateFmt = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  if (isAllDay) {
    const startDay = formatLocalDateOnly(startDate);
    const endDay = formatLocalDateOnly(endDate);
    if (startDay === endDay) {
      return `${dateFmt.format(startDate)} (All Day)`;
    }
    return `${dateFmt.format(startDate)} – ${dateFmt.format(endDate)} (All Day)`;
  }

  const timeFmt = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

  const sameDay = formatLocalDateOnly(startDate) === formatLocalDateOnly(endDate);
  if (sameDay) {
    return `${dateFmt.format(startDate)}, ${timeFmt.format(startDate)}–${timeFmt.format(endDate)}`;
  }
  return `${dateFmt.format(startDate)} ${timeFmt.format(startDate)} – ${dateFmt.format(endDate)} ${timeFmt.format(endDate)}`;
}

function findUnambiguousCalendar(
  calendars: CalendarInfo[],
  query?: string | null,
): { match?: CalendarInfo; ambiguous?: CalendarInfo[] } {
  const q = query?.trim().toLowerCase();
  if (!q) return {};

  const tiers: CalendarInfo[][] = [
    calendars.filter((c) => `${c.title} (${c.source})`.toLowerCase() === q),
    calendars.filter((c) => c.title.toLowerCase() === q),
    calendars.filter((c) => c.source.toLowerCase() === q),
    calendars.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.source.toLowerCase().includes(q) ||
        `${c.title} (${c.source})`.toLowerCase().includes(q),
    ),
  ];

  for (const hits of tiers) {
    if (hits.length === 1) return { match: hits[0] };
    if (hits.length > 1) return { ambiguous: hits };
  }

  return {};
}

export function resolveCalendarSelection(
  calendars: CalendarInfo[],
  suggestedCalendar?: string | null,
  defaultCalendarPref?: string,
  savedDefaultCalendarId?: string | null,
): CalendarSelectionResult {
  if (calendars.length === 0) {
    return { source: "none" };
  }

  if (suggestedCalendar?.trim()) {
    const suggested = findUnambiguousCalendar(calendars, suggestedCalendar);
    if (suggested.match) {
      return { calendarId: suggested.match.id, source: "suggested" };
    }
    if (suggested.ambiguous) {
      if (savedDefaultCalendarId) {
        const narrowedSaved = suggested.ambiguous.find((c) => c.id === savedDefaultCalendarId);
        if (narrowedSaved) {
          return { calendarId: narrowedSaved.id, source: "suggested" };
        }
      }
      // If user also has a default preference that narrows down the ambiguous set, prefer that
      if (defaultCalendarPref?.trim()) {
        const narrowed = findUnambiguousCalendar(suggested.ambiguous, defaultCalendarPref);
        if (narrowed.match) {
          return { calendarId: narrowed.match.id, source: "suggested" };
        }
      }
      return {
        ambiguousMatches: suggested.ambiguous,
        query: suggestedCalendar.trim(),
        source: "suggested",
      };
    }
  }

  if (savedDefaultCalendarId) {
    const saved = calendars.find((c) => c.id === savedDefaultCalendarId);
    if (saved) {
      return { calendarId: saved.id, source: "preference" };
    }
  }

  if (defaultCalendarPref?.trim()) {
    const pref = findUnambiguousCalendar(calendars, defaultCalendarPref);
    if (pref.match) {
      return { calendarId: pref.match.id, source: "preference" };
    }
    if (pref.ambiguous) {
      return {
        ambiguousMatches: pref.ambiguous,
        query: defaultCalendarPref.trim(),
        source: "preference",
      };
    }
  }

  const sysDefault = calendars.find((c) => c.isDefault);
  return { calendarId: (sysDefault ?? calendars[0]).id, source: "default" };
}

export function matchCalendarId(
  calendars: CalendarInfo[],
  suggestedCalendar?: string | null,
  defaultCalendarPref?: string,
  savedDefaultCalendarId?: string | null,
): string | undefined {
  return resolveCalendarSelection(calendars, suggestedCalendar, defaultCalendarPref, savedDefaultCalendarId).calendarId;
}
