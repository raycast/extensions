import { CalendarDate, addDays, toCalendarDate, weekdayOf, zonedParts, zonedTimeToDate } from "./time";

/**
 * Parses the time part of a search like "3pm", "mon 9:30", "dec 24", "tomorrow 8am ET", "+2h".
 * Unknown or conflicting terms invalidate the entire query.
 */
export interface TimeQuery {
  /** The instant selected by a valid query. */
  at?: Date;
  rest: string[];
}

const ZONES: Record<string, string> = {
  utc: "UTC",
  gmt: "UTC",
  ist: "Asia/Kolkata",
  et: "America/New_York",
  est: "America/New_York",
  edt: "America/New_York",
  ct: "America/Chicago",
  cst: "America/Chicago",
  cdt: "America/Chicago",
  pt: "America/Los_Angeles",
  pst: "America/Los_Angeles",
  pdt: "America/Los_Angeles",
  bst: "Europe/London",
  uk: "Europe/London",
  cet: "Europe/Berlin",
  cest: "Europe/Berlin",
  jst: "Asia/Tokyo",
  hkt: "Asia/Hong_Kong",
  sgt: "Asia/Singapore",
  kst: "Asia/Seoul",
  aest: "Australia/Sydney",
  aedt: "Australia/Sydney",
  sast: "Africa/Johannesburg",
};

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** "dec", "december", "sept" → 11 / 8; anything else → -1. */
function monthIndex(token: string): number {
  if (token.length < 3) return -1;
  if (token === "sept") return 8;
  return MONTH_NAMES.findIndex((name) => name.startsWith(token));
}

function weekdayIndex(token: string): number {
  if (token.length < 3) return -1;
  const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const index = WEEKDAYS.findIndex((d) => token.startsWith(d));
  if (index < 0) return -1;
  // Accept "tue", "tues", "tuesday" but not "tuesdayx".
  return names[index].startsWith(token) || token === "tues" || token === "thur" || token === "thurs" ? index : -1;
}

function parseClock(token: string): { hour: number; minute: number } | undefined {
  if (token === "noon") return { hour: 12, minute: 0 };
  if (token === "midnight") return { hour: 0, minute: 0 };
  const match = /^(\d{1,2})(?::(\d{2}))?(am|pm|a|p)?$/.exec(token);
  if (!match) return undefined;
  const [, h, m, suffix] = match;
  if (m === undefined && suffix === undefined) return undefined; // a bare number is not a time
  let hour = Number(h);
  const minute = m === undefined ? 0 : Number(m);
  if (minute > 59) return undefined;
  if (suffix) {
    if (hour < 1 || hour > 12) return undefined;
    const pm = suffix.startsWith("p");
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  } else if (hour > 23) return undefined;
  return { hour, minute };
}

function parseRelative(token: string): number | undefined {
  const match = /^([+-])?(\d+(?:\.\d+)?)(m|min|mins|h|hr|hrs|d|day|days)$/.exec(token);
  if (!match) return undefined;
  const [, sign, amount, unit] = match;
  const unitMs = unit.startsWith("m") ? 60000 : unit.startsWith("h") ? 3600000 : 86400000;
  return (sign === "-" ? -1 : 1) * Number(amount) * unitMs;
}

export function parseTimeQuery(text: string, now: Date, localTimeZone: string): TimeQuery {
  // Join "9:30 am" into "9:30am", and split off commas.
  const raw = text.toLowerCase().replace(/,/g, " ").split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  for (const token of raw) {
    if (
      /^(am|pm|a\.m\.|p\.m\.)$/.test(token) &&
      tokens.length &&
      /^\d{1,2}(:\d{2})?$/.test(tokens[tokens.length - 1])
    ) {
      tokens[tokens.length - 1] += token.replace(/\./g, "");
    } else {
      tokens.push(token);
    }
  }

  let zone: string | undefined;
  let clock: { hour: number; minute: number } | undefined;
  let date: { month: number; day: number; year?: number } | undefined;
  let weekday: number | undefined;
  let dayShift: number | undefined;
  let relative = 0;
  let matched = false;
  const rest: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const next = tokens[i + 1];
    const hasDate = date !== undefined || weekday !== undefined || dayShift !== undefined;

    if (token === "now") {
      matched = true;
      continue;
    }
    if (token === "today" || token === "tomorrow" || token === "yesterday" || token === "tmrw") {
      if (hasDate) return { rest: [token] };
      dayShift = token === "yesterday" ? -1 : token === "today" ? 0 : 1;
      matched = true;
      continue;
    }
    if (token === "in" && next && parseRelative(next) !== undefined) {
      relative += parseRelative(next)!;
      matched = true;
      i++;
      continue;
    }
    if (token === "at" && next && parseClock(next)) continue;
    const rel = parseRelative(token);
    if (rel !== undefined && /^[+-]/.test(token)) {
      relative += rel;
      matched = true;
      continue;
    }
    if (Object.hasOwn(ZONES, token)) {
      if (zone) return { rest: [token] };
      zone = ZONES[token];
      continue;
    }
    const time = parseClock(token);
    if (time) {
      if (clock) return { rest: [token] };
      clock = time;
      matched = true;
      continue;
    }
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(token);
    if (iso) {
      if (hasDate) return { rest: [token] };
      date = { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
      matched = true;
      continue;
    }
    const month = monthIndex(token);
    if (month >= 0 && next && /^\d{1,2}(st|nd|rd|th)?$/.test(next)) {
      if (hasDate) return { rest: [token] };
      date = { month: month + 1, day: parseInt(next, 10) };
      matched = true;
      i++;
      continue;
    }
    if (/^\d{1,2}(st|nd|rd|th)?$/.test(token) && next && monthIndex(next) >= 0) {
      if (hasDate) return { rest: [token] };
      date = { month: monthIndex(next) + 1, day: parseInt(token, 10) };
      matched = true;
      i++;
      continue;
    }
    const wd = weekdayIndex(token);
    if (wd >= 0) {
      if (hasDate) return { rest: [token] };
      weekday = wd;
      matched = true;
      continue;
    }
    rest.push(token);
  }

  if (!matched || rest.length) return { rest };
  if (!clock && !date && weekday === undefined && dayShift === undefined) {
    // Preserve the actual instant during the repeated hour at the end of DST.
    const at = new Date(now.getTime() + relative);
    return { at: Number.isNaN(at.getTime()) ? undefined : at, rest };
  }

  const tz = zone ?? localTimeZone;
  const today = toCalendarDate(now, tz);
  let day: CalendarDate = addDays(today, dayShift ?? 0);
  if (date) {
    day = { year: date.year ?? today.year, month: date.month, day: date.day };
    // "jan 5" in December means next January.
    if (
      !date.year &&
      Date.UTC(day.year, day.month - 1, day.day) < Date.UTC(today.year, today.month - 1, today.day) - 60 * 86400000
    ) {
      day = { ...day, year: day.year + 1 };
    }
  } else if (weekday !== undefined) {
    day = addDays(today, (weekday - weekdayOf(today) + 7) % 7);
  }

  const parts = zonedParts(now, tz);
  const { hour, minute } = clock ?? { hour: parts.hour, minute: parts.minute };
  const base = zonedTimeToDate(day, hour, minute, tz);
  // Date.UTC normalizes invalid dates and DST gaps. Require the requested wall time to exist.
  const actual = zonedParts(base, tz);
  if (
    actual.year !== day.year ||
    actual.month !== day.month ||
    actual.day !== day.day ||
    actual.hour !== hour ||
    actual.minute !== minute
  )
    return { rest };
  const at = new Date(base.getTime() + relative);
  return { at: Number.isNaN(at.getTime()) ? undefined : at, rest };
}
