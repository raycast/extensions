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

export function parseStrictDateInput(value: string, isAllDay: boolean): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (isAllDay) {
    const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
    if (!dateOnlyMatch) return null;
    return buildValidLocalDate(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]), Number(dateOnlyMatch[3]));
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
    const normalized = trimmed.replace(" ", "T");
    const parsed = new Date(normalized);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const localDate = new Date(year, month - 1, day, hour, minute, second, 0);
  return Number.isNaN(localDate.getTime()) ? null : localDate;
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
): string | undefined {
  return resolveCalendarSelection(calendars, suggestedCalendar, defaultCalendarPref).calendarId;
}
