import { formatLocalDateOnly, formatLocalISO, parseDateInput } from "./date-utils";
import { ExistingCalendarEvent } from "./types";

export type VizKind =
  | "conflict"
  | "timezone"
  | "overnight"
  | "cross-month"
  | "multi-day"
  | "ambiguous"
  | "same-day"
  | "week-timed"
  | "week-allday"
  | "month"
  | "far";

export interface TimeAxisWindow {
  startHour: number;
  endHour: number;
}

export interface DayLayoutTransition {
  /** 0 = 1-column clear layout, 1 = 2-column conflict layout */
  splitT: number;
  /** 0 = emerald clear accent, 1 = amber conflict accent */
  colorT: number;
  /** 0..1 opacity multiplier for the overlap hatch */
  hatchOpacity: number;
  /** Interpolated visual start/end of the new event card during the slide */
  visualStartDate: Date;
  visualEndDate: Date;
  /** Existing event keys/IDs participating in the left split lane during this frame */
  splitEventKeys: string[];
  /** Optional overlap badge text held briefly while transitioning out of conflict */
  overlapLabel?: string;
  /** Optional horizontal page slide offset for stepping between days in forceDayView */
  pageSlideOffsetX?: number;
  /** Optional opacity for horizontal page slide */
  pageSlideOpacity?: number;
}

export interface WeekDayZoomTransition {
  direction: "week-to-day" | "day-to-week";
  /** 0 = 7-day week view, 1 = single-day expanded view */
  zoomT: number;
  /** 0 = week-side day column, 1 = focus day column (for week-to-day) or vice versa */
  slideT: number;
  /** The day key (YYYY-MM-DD) being zoomed into or out of */
  focusDayKey: string;
  /** The week-side day key (YYYY-MM-DD) we came from or are sliding to */
  weekDayKey: string;
  /** Interpolated visual time of the event card */
  visualStartDate: Date;
  visualEndDate: Date;
  /** Whether the single-day side is a conflict (amber 2-col) vs clear (emerald 1-col) */
  daySideConflict: boolean;
  /** Existing event keys participating in the conflict split on the single-day side */
  splitEventKeys: string[];
  /** Optional overlap badge text for conflict zoom frames */
  overlapLabel?: string;
}

export interface WeekSlideTransition {
  fromDayKey: string;
  toDayKey: string;
  slideT: number;
  visualStartDate: Date;
  visualEndDate: Date;
}

export interface MonthSlideTransition {
  fromDayKey: string;
  toDayKey: string;
  slideT: number;
  crossMonthDir: -1 | 0 | 1;
}

export interface WeekMonthMorphTransition {
  direction: "week-to-month" | "month-to-week";
  weekMode: "timed" | "allday";
  /** 0 = 7-day Week view, 1 = Target Month view */
  morphT: number;
  /** 0..1 staged lead/follow glide */
  slideT: number;
  weekDayKey: string;
  monthDayKey: string;
  visualStartDate: Date;
  visualEndDate: Date;
  monthSideConflict: boolean;
  overlapLabel?: string;
}

export interface MonthDayZoomTransition {
  direction: "month-to-day" | "day-to-month";
  monthVariant: "month" | "far";
  /** 0 = Month/Far calendar, 1 = Single-Day timeline */
  zoomT: number;
  monthDayKey: string;
  dayKey: string;
  visualStartDate: Date;
  visualEndDate: Date;
  daySideConflict: boolean;
  splitEventKeys: string[];
  overlapLabel?: string;
}

export interface MonthFarMorphTransition {
  direction: "month-to-far" | "far-to-month";
  /** 0 = Target Month, 1 = 12-Month Horizon */
  farT: number;
  fromDayKey: string;
  toDayKey: string;
  slideT: number;
}

export type ScheduleStatus = "loading" | "error" | "partial" | "ready";

export interface VizInput {
  title: string;
  startDate: Date;
  endDate: Date;
  isAllDay: boolean;
  calendarTitle?: string;
  calendarColor?: string;
  location?: string;
  sourceTimezone?: string | null;
  sourceTimeSummary?: string | null;
  alternateDates?: string[];
  existingEvents: ExistingCalendarEvent[];
  scheduleStatus?: ScheduleStatus;
  appearance: "dark" | "light";
  now?: Date;
  timeAxis?: TimeAxisWindow | null;
  dayTransition?: DayLayoutTransition | null;
  weekDayZoom?: WeekDayZoomTransition | null;
  weekSlide?: WeekSlideTransition | null;
  monthSlide?: MonthSlideTransition | null;
  weekMonthMorph?: WeekMonthMorphTransition | null;
  monthDayZoom?: MonthDayZoomTransition | null;
  monthFarMorph?: MonthFarMorphTransition | null;
  forceDayView?: boolean;
  /** Ratchet: once the user has zoomed out to Month/Far view, stay in Month/Far instead of dropping back to Week/Day. */
  preferMonthView?: boolean;
}

export interface ConflictAnalysis {
  overlappingTimed: Array<{
    event: ExistingCalendarEvent;
    start: Date;
    end: Date;
    overlapMinutes: number;
  }>;
  overlappingRangeCount: number;
  nextFreeStart: Date | null;
}

export interface VizResult {
  kind: VizKind;
  label: string;
  svg: string;
  dataUri: string;
  conflicts: ConflictAnalysis;
  dayEventCount: number;
}

interface Palette {
  bg: string;
  surface: string;
  surface2: string;
  gridLine: string;
  gridLineSoft: string;
  border: string;
  text: string;
  text2: string;
  text3: string;
  weekendBg: string;
  todayBg: string;
  todayRing: string;
  coral: string;
  coralSoft: string;
  coralBorder: string;
  blue: string;
  blueSoft: string;
  blueBorder: string;
  indigo: string;
  indigoSoft: string;
  indigoBorder: string;
  emerald: string;
  emeraldSoft: string;
  emeraldBorder: string;
  amber: string;
  amberSoft: string;
  amberBorder: string;
  purple: string;
  purpleSoft: string;
  purpleBorder: string;
  ghostBg: string;
  ghostBorder: string;
  ghostText: string;
  nightBg: string;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DOW_UPPER = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function getPalette(appearance: "dark" | "light"): Palette {
  if (appearance === "light") {
    return {
      bg: "#ffffff",
      surface: "#f4f5f7",
      surface2: "#ebedf1",
      gridLine: "rgba(15, 23, 42, 0.09)",
      gridLineSoft: "rgba(15, 23, 42, 0.05)",
      border: "rgba(15, 23, 42, 0.12)",
      text: "#111827",
      text2: "#4b5563",
      text3: "#858d9d",
      weekendBg: "rgba(15, 23, 42, 0.025)",
      todayBg: "rgba(229, 72, 77, 0.10)",
      todayRing: "#e5484d",
      coral: "#e5484d",
      coralSoft: "rgba(229, 72, 77, 0.13)",
      coralBorder: "rgba(229, 72, 77, 0.42)",
      blue: "#2563eb",
      blueSoft: "rgba(37, 99, 235, 0.12)",
      blueBorder: "rgba(37, 99, 235, 0.38)",
      indigo: "#4f46e5",
      indigoSoft: "rgba(79, 70, 229, 0.12)",
      indigoBorder: "rgba(79, 70, 229, 0.38)",
      emerald: "#059669",
      emeraldSoft: "rgba(5, 150, 105, 0.12)",
      emeraldBorder: "rgba(5, 150, 105, 0.38)",
      amber: "#d97706",
      amberSoft: "rgba(217, 119, 6, 0.14)",
      amberBorder: "rgba(217, 119, 6, 0.45)",
      purple: "#7c3aed",
      purpleSoft: "rgba(124, 58, 237, 0.12)",
      purpleBorder: "rgba(124, 58, 237, 0.38)",
      ghostBg: "rgba(15, 23, 42, 0.055)",
      ghostBorder: "rgba(15, 23, 42, 0.12)",
      ghostText: "#6b7280",
      nightBg: "rgba(30, 41, 59, 0.05)",
    };
  }
  return {
    bg: "#18191e",
    surface: "#202229",
    surface2: "#282b34",
    gridLine: "rgba(255, 255, 255, 0.09)",
    gridLineSoft: "rgba(255, 255, 255, 0.045)",
    border: "rgba(255, 255, 255, 0.11)",
    text: "#f3f4f6",
    text2: "#a1a8b8",
    text3: "#6e7688",
    weekendBg: "rgba(255, 255, 255, 0.02)",
    todayBg: "rgba(255, 99, 99, 0.15)",
    todayRing: "#ff6363",
    coral: "#ff6363",
    coralSoft: "rgba(255, 99, 99, 0.16)",
    coralBorder: "rgba(255, 99, 99, 0.50)",
    blue: "#60a5fa",
    blueSoft: "rgba(96, 165, 250, 0.17)",
    blueBorder: "rgba(96, 165, 250, 0.48)",
    indigo: "#818cf8",
    indigoSoft: "rgba(129, 140, 248, 0.17)",
    indigoBorder: "rgba(129, 140, 248, 0.48)",
    emerald: "#34d399",
    emeraldSoft: "rgba(52, 211, 153, 0.16)",
    emeraldBorder: "rgba(52, 211, 153, 0.46)",
    amber: "#fbbf24",
    amberSoft: "rgba(251, 191, 36, 0.16)",
    amberBorder: "rgba(251, 191, 36, 0.48)",
    purple: "#c084fc",
    purpleSoft: "rgba(192, 132, 252, 0.16)",
    purpleBorder: "rgba(192, 132, 252, 0.48)",
    ghostBg: "rgba(255, 255, 255, 0.06)",
    ghostBorder: "rgba(255, 255, 255, 0.11)",
    ghostText: "#8d96a8",
    nightBg: "rgba(129, 140, 248, 0.06)",
  };
}

function stripXmlControlChars(str: string): string {
  // Remove XML 1.0 illegal control characters (preserve TAB=0x09, LF=0x0A, CR=0x0D)
  let out = "";
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    const forbidden =
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0xfffe ||
      code === 0xffff;
    if (!forbidden) {
      out += str[i];
    }
  }
  return out;
}

function escapeXml(str: string): string {
  return stripXmlControlChars(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function visualLength(str: string): number {
  let units = 0;
  for (let i = 0; i < str.length; i++) {
    units += str.charCodeAt(i) > 0x2e80 ? 1.8 : 1;
  }
  return units;
}

function truncate(str: string, max: number): string {
  const clean = stripXmlControlChars(str).trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(1, max - 1))}…`;
}

function truncateVisual(str: string, maxUnits: number): string {
  const clean = stripXmlControlChars(str).trim();
  let units = 0;
  for (let i = 0; i < clean.length; i++) {
    const w = clean.charCodeAt(i) > 0x2e80 ? 1.8 : 1;
    if (units + w > maxUnits) {
      return `${clean.slice(0, Math.max(1, i - 1)).trimEnd()}…`;
    }
    units += w;
  }
  return clean;
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, d.getHours(), d.getMinutes(), d.getSeconds(), 0);
}

function computeRollingWeekOrigin(targetDate: Date, now: Date): Date {
  const todayStart = startOfLocalDay(now);
  const targetStart = startOfLocalDay(targetDate);
  const delta = diffCalendarDays(todayStart, targetStart);
  if (delta < 0) {
    return targetStart;
  }
  if (delta <= 6) {
    return todayStart;
  }
  return addDays(targetStart, -3);
}

function diffCalendarDays(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

function formatShortTime(d: Date): string {
  const h = d.getHours();
  const m = d.getMinutes();
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12} ${period}` : `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

function formatCompactTime(d: Date): string {
  const h = d.getHours();
  const m = d.getMinutes();
  const p = h >= 12 ? "p" : "a";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12}${p}` : `${h12}:${String(m).padStart(2, "0")}${p}`;
}

function formatDurationLabel(start: Date, end: Date, isAllDay: boolean): string {
  if (isAllDay) {
    const days = Math.max(1, diffCalendarDays(start, end) + 1);
    return days === 1 ? "All-day" : `${days} days`;
  }
  const mins = Math.max(1, Math.round((end.getTime() - start.getTime()) / 60_000));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}

function formatRelativeBadge(start: Date, end: Date, isAllDay: boolean, now: Date): string {
  const deltaDays = diffCalendarDays(now, start);
  if (isAllDay) {
    const span = Math.max(1, diffCalendarDays(start, end) + 1);
    if (span > 1) return `${span} days`;
    if (deltaDays === 0) return "Today";
    if (deltaDays === 1) return "Tomorrow";
    if (deltaDays === -1) return "Yesterday";
    if (deltaDays > 1 && deltaDays < 60) return `In ${deltaDays} days`;
    if (deltaDays >= 60) return `In ${Math.round(deltaDays / 30)} mo`;
    return `${Math.abs(deltaDays)}d ago`;
  }

  if (now.getTime() >= start.getTime() && now.getTime() < end.getTime()) {
    const elapsedMins = Math.round((now.getTime() - start.getTime()) / 60_000);
    return elapsedMins <= 15 ? "Starting now" : "In progress";
  }

  if (deltaDays === 0) {
    const diffMins = Math.round((start.getTime() - now.getTime()) / 60_000);
    if (diffMins > 0 && diffMins < 60) return `In ${diffMins}m`;
    if (diffMins >= 60) {
      const h = Math.floor(diffMins / 60);
      const m = diffMins % 60;
      return m === 0 ? `In ${h}h` : `In ${h}h ${String(m).padStart(2, "0")}m`;
    }
    if (diffMins >= -15) return "Starting now";
    return "Earlier today";
  }
  if (deltaDays === 1) return "Tomorrow";
  if (deltaDays === -1) return "Yesterday";
  if (deltaDays > 1 && deltaDays < 60) return `In ${deltaDays} days`;
  if (deltaDays >= 60) return `In ${Math.round(deltaDays / 30)} mo`;
  return `${Math.abs(deltaDays)}d ago`;
}

function formatSubtitle(start: Date, end: Date, isAllDay: boolean, calendarTitle?: string): string {
  const sDate = `${DOW_SHORT[start.getDay()]}, ${MONTH_SHORT[start.getMonth()]} ${start.getDate()}`;
  const calSuffix = calendarTitle ? ` · ${truncate(calendarTitle, 20)}` : "";

  if (isAllDay) {
    const span = diffCalendarDays(start, end) + 1;
    if (span <= 1) {
      return `${sDate}, ${start.getFullYear()} · All-day${calSuffix}`;
    }
    const eDate = `${DOW_SHORT[end.getDay()]}, ${MONTH_SHORT[end.getMonth()]} ${end.getDate()}, ${end.getFullYear()}`;
    return `${sDate} – ${eDate} · All-day`;
  }

  const sameDay = formatLocalDateOnly(start) === formatLocalDateOnly(end);
  if (sameDay) {
    return `${sDate} · ${formatShortTime(start)} – ${formatShortTime(end)}${calSuffix}`;
  }
  const eDate = `${DOW_SHORT[end.getDay()]} ${MONTH_SHORT[end.getMonth()]} ${end.getDate()}`;
  return `${sDate} ${formatShortTime(start)} → ${eDate} ${formatShortTime(end)}`;
}

function getMonthCells(year: number, month: number): Array<{ day: number; inMonth: boolean; dateKey: string }> {
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();
  const cells: Array<{ day: number; inMonth: boolean; dateKey: string }> = [];

  for (let i = firstDow - 1; i >= 0; i--) {
    const d = new Date(year, month - 1, prevMonthDays - i);
    cells.push({ day: prevMonthDays - i, inMonth: false, dateKey: formatLocalDateOnly(d) });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, month, day);
    cells.push({ day, inMonth: true, dateKey: formatLocalDateOnly(d) });
  }
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    const d = new Date(year, month + 1, nextDay);
    cells.push({ day: nextDay, inMonth: false, dateKey: formatLocalDateOnly(d) });
    nextDay++;
  }
  return cells;
}

export function computeContextWindow(
  startDate: Date,
  endDate: Date,
  isAllDay: boolean,
  now = new Date(),
  preferMonthView = false,
): { windowStart: string; windowEnd: string } {
  const deltaDays = diffCalendarDays(now, startDate);
  const occEndDay = getDraftOccupiedEndDay(startDate, endDate, isAllDay);
  const spanDays = Math.max(1, diffCalendarDays(startDate, occEndDay) + 1);

  if (!preferMonthView && deltaDays >= -2 && deltaDays <= 6 && spanDays <= 2) {
    // Stable rolling window anchored to Today so nudging within the week reuses the same fetch
    const todayStart = startOfLocalDay(now);
    const weekStart = addDays(todayStart, -2);
    const weekEnd = addDays(todayStart, 8);
    return {
      windowStart: formatLocalISO(weekStart),
      windowEnd: formatLocalISO(new Date(weekEnd.getFullYear(), weekEnd.getMonth(), weekEnd.getDate(), 23, 59, 59)),
    };
  }

  // Otherwise fetch the month(s) covering start..end plus the following day for overnight slot checks
  const monthStart = new Date(startDate.getFullYear(), startDate.getMonth(), 1, 0, 0, 0);
  const monthEnd = new Date(occEndDay.getFullYear(), occEndDay.getMonth() + 1, 1, 23, 59, 59);
  return {
    windowStart: formatLocalISO(monthStart),
    windowEnd: formatLocalISO(monthEnd),
  };
}

export function computeFocusWindow(
  startDate: Date,
  endDate: Date,
  isAllDay: boolean,
): { focusStartDate: string; focusEndDate: string } {
  const startDay = startOfLocalDay(startDate);
  const occEndDay = getDraftOccupiedEndDay(startDate, endDate, isAllDay);
  // Cover full occupied day(s) plus the following day so overnight next-free-slot searches are complete.
  const endBound = addDays(occEndDay, 2);
  return {
    focusStartDate: formatLocalISO(startDay),
    focusEndDate: formatLocalISO(endBound),
  };
}

export function isEventBlocking(ev: ExistingCalendarEvent): boolean {
  switch (ev.availability) {
    case "free":
      return false;
    case "busy":
    case "unavailable":
    case "tentative":
      return true;
    case "notSupported":
    default:
      // Fallback for calendars without availability support: timed blocks, all-day is advisory.
      return !ev.isAllDay;
  }
}

export interface OccupiedInterval {
  startMs: number;
  endMs: number;
  startDayKey: string;
  endDayKey: string;
}

export function getOccupiedIntervalForRange(startDate: Date, endDate: Date, isAllDay: boolean): OccupiedInterval {
  if (isAllDay) {
    const startDay = startOfLocalDay(startDate);
    const rawEndDay = startOfLocalDay(endDate);
    const endDay = rawEndDay.getTime() < startDay.getTime() ? startDay : rawEndDay;
    const endExclusive = addDays(endDay, 1);
    return {
      startMs: startDay.getTime(),
      endMs: endExclusive.getTime(),
      startDayKey: formatLocalDateOnly(startDay),
      endDayKey: formatLocalDateOnly(endDay),
    };
  }
  const startMs = startDate.getTime();
  const endMs = Math.max(startMs, endDate.getTime());
  const startDayKey = formatLocalDateOnly(startDate);
  // Half-open [start, end): a timed event ending at exact 00:00:00.000 does NOT occupy the next day.
  const endDayKey = endMs > startMs ? formatLocalDateOnly(new Date(endMs - 1)) : startDayKey;
  return { startMs, endMs, startDayKey, endDayKey };
}

function getEventOccupiedInterval(ev: ExistingCalendarEvent): OccupiedInterval {
  const evStart = parseDateInput(ev.startDate, ev.isAllDay);
  const evEnd = parseDateInput(ev.endDate, ev.isAllDay);
  return getOccupiedIntervalForRange(evStart, evEnd, ev.isAllDay);
}

export function getDraftOccupiedEndDay(startDate: Date, endDate: Date, isAllDay: boolean): Date {
  if (isAllDay) {
    const s = startOfLocalDay(startDate);
    const e = startOfLocalDay(endDate);
    return e.getTime() < s.getTime() ? s : e;
  }
  if (endDate.getTime() > startDate.getTime()) {
    return startOfLocalDay(new Date(endDate.getTime() - 1));
  }
  return startOfLocalDay(startDate);
}

export function detectConflicts(
  startDate: Date,
  endDate: Date,
  isAllDay: boolean,
  existingEvents: ExistingCalendarEvent[],
): ConflictAnalysis {
  const overlappingTimed: ConflictAnalysis["overlappingTimed"] = [];
  let overlappingRangeCount = 0;

  const draftInterval = getOccupiedIntervalForRange(startDate, endDate, isAllDay);
  const blockingIntervals: Array<{ startMs: number; endMs: number }> = [];

  for (const ev of existingEvents) {
    const evIv = getEventOccupiedInterval(ev);
    if (evIv.endDayKey >= draftInterval.startDayKey && evIv.startDayKey <= draftInterval.endDayKey) {
      overlappingRangeCount++;
    }

    if (isAllDay) continue;
    if (!isEventBlocking(ev)) continue;
    if (evIv.endMs <= evIv.startMs) continue;

    blockingIntervals.push({ startMs: evIv.startMs, endMs: evIv.endMs });

    const overlapStart = Math.max(draftInterval.startMs, evIv.startMs);
    const overlapEnd = Math.min(draftInterval.endMs, evIv.endMs);
    if (overlapEnd > overlapStart) {
      overlappingTimed.push({
        event: ev,
        start: new Date(evIv.startMs),
        end: new Date(evIv.endMs),
        overlapMinutes: Math.max(1, Math.round((overlapEnd - overlapStart) / 60_000)),
      });
    }
  }

  let nextFreeStart: Date | null = null;
  if (!isAllDay && overlappingTimed.length > 0) {
    const durationMs = Math.max(60_000, draftInterval.endMs - draftInterval.startMs);
    // Merge blocking intervals into sorted disjoint blocks so a single linear walk finds the earliest exact slot.
    blockingIntervals.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
    const merged: Array<{ startMs: number; endMs: number }> = [];
    for (const iv of blockingIntervals) {
      const last = merged[merged.length - 1];
      if (last && iv.startMs <= last.endMs) {
        last.endMs = Math.max(last.endMs, iv.endMs);
      } else {
        merged.push({ startMs: iv.startMs, endMs: iv.endMs });
      }
    }

    let candidate = Math.max(...overlappingTimed.map((c) => c.end.getTime()));
    const dayEndLimit = addDays(startOfLocalDay(startDate), 1).getTime() - 60_000;

    for (const block of merged) {
      if (block.endMs <= candidate) continue;
      if (block.startMs >= candidate + durationMs) break;
      candidate = Math.max(candidate, block.endMs);
      if (candidate > dayEndLimit) break;
    }

    if (candidate <= dayEndLimit) {
      nextFreeStart = new Date(candidate);
    }
  }

  return { overlappingTimed, overlappingRangeCount, nextFreeStart };
}

function countEventsOnDay(dateKey: string, existingEvents: ExistingCalendarEvent[]): number {
  let count = 0;
  for (const ev of existingEvents) {
    const iv = getEventOccupiedInterval(ev);
    if (dateKey >= iv.startDayKey && dateKey <= iv.endDayKey) {
      count++;
    }
  }
  return count;
}

// Frameless transparent canvas so the calendar fills Raycast's <Detail> pane natively without a card-in-card box.
function svgWrap(w: number, h: number, _p: Palette, inner: string): string {
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif">${inner}</svg>`;
}

function svgTopBar(
  w: number,
  p: Palette,
  title: string,
  subtitle: string,
  badgeText: string,
  accent: string,
  accentSoft: string,
  accentBorder: string,
): string {
  const safeBadge = truncateVisual(badgeText, 20);
  const badgeW = Math.max(76, Math.ceil(visualLength(safeBadge) * 6.8 + 22));
  const badgeX = w - badgeW - 2;
  const titleMaxW = Math.max(60, badgeX - 30);
  const titleBudget = Math.max(8, Math.floor(titleMaxW / 8.8));
  const subBudget = Math.max(12, Math.floor((w - 30) / 6.4));
  return `
    <defs><clipPath id="hdr-title-clip"><rect x="20" y="0" width="${titleMaxW.toFixed(1)}" height="52"/></clipPath></defs>
    <circle cx="9" cy="18" r="5" fill="${accent}"/>
    <text x="22" y="22" fill="${p.text}" font-size="15.5" font-weight="650" letter-spacing="-0.2" clip-path="url(#hdr-title-clip)">${escapeXml(truncateVisual(title, titleBudget))}</text>
    <text x="22" y="40" fill="${p.text2}" font-size="11.5">${escapeXml(truncateVisual(subtitle, subBudget))}</text>
    <rect x="${badgeX}" y="7" width="${badgeW}" height="24" rx="12" fill="${accentSoft}" stroke="${accentBorder}"/>
    <text x="${badgeX + badgeW / 2}" y="23" text-anchor="middle" fill="${accent}" font-size="11" font-weight="620">${escapeXml(safeBadge)}</text>
    <line x1="2" y1="52" x2="${w - 2}" y2="52" stroke="${p.gridLine}"/>
  `;
}

function getLocalDayDurationHours(dayDate: Date): number {
  const dayStart = startOfLocalDay(dayDate);
  const dayEnd = addDays(dayStart, 1);
  return Math.max(1, (dayEnd.getTime() - dayStart.getTime()) / 3_600_000);
}

function getWallClockHours(date: Date): number {
  return date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600 + date.getMilliseconds() / 3_600_000;
}

function formatWallClockHourLabel(hour: number, compact: boolean): string {
  const mod = ((Math.round(hour) % 24) + 24) % 24;
  if (compact) {
    return mod === 0 ? "12a" : mod < 12 ? `${mod}a` : mod === 12 ? "12p" : `${mod - 12}p`;
  }
  return mod === 0 ? "12 AM" : mod < 12 ? `${mod} AM` : mod === 12 ? "12 PM" : `${mod - 12} PM`;
}

function formatAxisHourLabel(dayDate: Date, elapsedHr: number, compact: boolean): string {
  const dayStart = startOfLocalDay(dayDate);
  const dayHrs = getLocalDayDurationHours(dayDate);
  if (Math.abs(dayHrs - 24) < 0.01) {
    return formatWallClockHourLabel(elapsedHr, compact);
  }
  const tickDate = new Date(dayStart.getTime() + elapsedHr * 3_600_000);
  const h = tickDate.getHours();
  const prevTickDate = elapsedHr >= 1 ? new Date(dayStart.getTime() + (elapsedHr - 1) * 3_600_000) : null;
  const isRepeatedFoldHour = Boolean(prevTickDate && prevTickDate.getHours() === h);
  if (compact) {
    const base = h === 0 ? "12a" : h < 12 ? `${h}a` : h === 12 ? "12p" : `${h - 12}p`;
    return isRepeatedFoldHour ? `${base}²` : base;
  }
  const base = h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`;
  return isRepeatedFoldHour ? `${base}*` : base;
}

function computeWeekWallClockTimeAxis(
  startDate: Date,
  endDate: Date,
  previous?: TimeAxisWindow | null,
  defaultSpan = 8,
): TimeAxisWindow {
  const dayStart = startOfLocalDay(startDate);
  const proj = projectTimedEventWallClockOnDay(startDate, endDate, dayStart);
  const evStartHr = proj ? proj.sHr : getWallClockHours(startDate);
  const rawEndHr = proj ? proj.eHr : 24;
  const evEndHr = Math.min(24, Math.max(evStartHr + 0.5, rawEndHr));
  const neededSpan = Math.min(24, Math.max(defaultSpan, Math.ceil(evEndHr) - Math.floor(evStartHr) + 2));

  if (previous) {
    const clampedPrevStart = Math.max(0, Math.min(24 - defaultSpan, previous.startHour));
    const clampedPrevEnd = Math.min(24, Math.max(clampedPrevStart + defaultSpan, previous.endHour));
    const prevSpan = Math.max(defaultSpan, clampedPrevEnd - clampedPrevStart);
    if (evStartHr >= clampedPrevStart && evEndHr <= clampedPrevEnd) {
      return { startHour: clampedPrevStart, endHour: clampedPrevEnd };
    }

    const span = Math.max(prevSpan, neededSpan);
    if (evStartHr < clampedPrevStart) {
      const startHour = Math.max(0, Math.min(24 - span, Math.floor(evStartHr) - 1));
      return { startHour, endHour: Math.min(24, startHour + span) };
    }
    const endHour = Math.min(24, Math.max(span, Math.ceil(evEndHr) + 1));
    return { startHour: Math.max(0, endHour - span), endHour };
  }

  const centered = Math.floor((evStartHr + evEndHr) / 2 - neededSpan / 2);
  const snapped = Math.round(centered / 2) * 2;
  const startHour = Math.max(0, Math.min(24 - neededSpan, snapped));
  return { startHour, endHour: Math.min(24, startHour + neededSpan) };
}

export function computeStableTimeAxis(
  startDate: Date,
  endDate: Date,
  previous?: TimeAxisWindow | null,
  defaultSpan = 8,
): TimeAxisWindow {
  const dayStart = startOfLocalDay(startDate);
  const dayHrs = Math.round(getLocalDayDurationHours(dayStart));
  const proj = projectTimedEventOntoDay(startDate, endDate, dayStart);
  const evStartHr = proj ? proj.sHr : startDate.getHours() + startDate.getMinutes() / 60;
  const rawEndHr = proj ? proj.eHr : dayHrs;
  const evEndHr = Math.min(dayHrs, Math.max(evStartHr + 0.5, rawEndHr));
  const neededSpan = Math.min(dayHrs, Math.max(defaultSpan, Math.ceil(evEndHr) - Math.floor(evStartHr) + 2));

  if (previous) {
    const prevSpan = Math.max(defaultSpan, previous.endHour - previous.startHour);
    // Keep the axis completely stationary while the event remains inside the visible window.
    if (evStartHr >= previous.startHour && evEndHr <= previous.endHour) {
      return previous;
    }

    const span = Math.max(prevSpan, neededSpan);
    if (evStartHr < previous.startHour) {
      const startHour = Math.max(0, Math.min(dayHrs - span, Math.floor(evStartHr) - 1));
      return { startHour, endHour: Math.min(dayHrs, startHour + span) };
    }
    const endHour = Math.min(dayHrs, Math.max(span, Math.ceil(evEndHr) + 1));
    return { startHour: Math.max(0, endHour - span), endHour };
  }

  // Initial / stateless placement: snap to a clean 2-hour anchor around the event with generous headroom.
  const centered = Math.floor((evStartHr + evEndHr) / 2 - neededSpan / 2);
  const snapped = Math.round(centered / 2) * 2;
  const startHour = Math.max(0, Math.min(dayHrs - neededSpan, snapped));
  return { startHour, endHour: Math.min(dayHrs, startHour + neededSpan) };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function parseColorRgba(color: string): [number, number, number, number] {
  const trimmed = color.trim();
  if (trimmed.startsWith("#")) {
    const hex = trimmed.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split("")
            .map((c) => c + c)
            .join("")
        : hex;
    const n = Number.parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const m = trimmed.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
  }
  return [128, 128, 128, 1];
}

function lerpColor(fromColor: string, toColor: string, t: number): string {
  const k = clamp01(t);
  if (k <= 0.001) return fromColor;
  if (k >= 0.999) return toColor;
  const [r1, g1, b1, a1] = parseColorRgba(fromColor);
  const [r2, g2, b2, a2] = parseColorRgba(toColor);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  const a = a1 + (a2 - a1) * k;
  return a >= 0.999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

export function getExistingEventKey(ev: ExistingCalendarEvent): string {
  return ev.id || `${ev.title}|${ev.startDate}|${ev.endDate}`;
}

/**
 * Staged single-day conflict <-> clear transition frame:
 * - Leaving conflict: slides vertically out of overlap first while hatch fades,
 *   then widens both lanes cleanly from 2 columns -> 1 full-width column.
 * - Entering conflict: splits lanes from 1 column -> 2 columns first so cards never
 *   collide mid-flight, then slides into the overlapping time slot as hatch fades in.
 */
export function computeDayTransitionFrame(
  direction: "enter-conflict" | "leave-conflict",
  progress: number,
  fromStart: Date,
  fromEnd: Date,
  toStart: Date,
  toEnd: Date,
  splitEventKeys: string[],
  overlapLabel?: string,
): DayLayoutTransition {
  const p = clamp01(progress);
  let splitT: number;
  let slideT: number;
  let colorT: number;
  let hatchOpacity: number;

  if (direction === "leave-conflict") {
    slideT = easeOutCubic(clamp01(p / 0.55));
    splitT = 1 - easeInOutCubic(clamp01((p - 0.32) / 0.68));
    colorT = 1 - easeInOutCubic(clamp01((p - 0.22) / 0.78));
    hatchOpacity = 1 - clamp01(p / 0.42);
  } else {
    splitT = easeInOutCubic(clamp01(p / 0.52));
    slideT = easeOutCubic(clamp01((p - 0.25) / 0.75));
    colorT = easeInOutCubic(clamp01((p - 0.18) / 0.82));
    hatchOpacity = clamp01((p - 0.45) / 0.55);
  }

  const visualStartDate = new Date(
    Math.round(fromStart.getTime() + (toStart.getTime() - fromStart.getTime()) * slideT),
  );
  const visualEndDate = new Date(Math.round(fromEnd.getTime() + (toEnd.getTime() - fromEnd.getTime()) * slideT));

  return {
    splitT,
    colorT,
    hatchOpacity,
    visualStartDate,
    visualEndDate,
    splitEventKeys,
    overlapLabel,
  };
}

/**
 * Staged 7-day Week <-> Single-Day zoom transition frame:
 * - week-to-day (e.g. Tomorrow -> Today): slides the card into the target day column first,
 *   then smoothly zooms that column open to fill the single-day timeline.
 * - day-to-week (e.g. Today -> Tomorrow): zooms the single-day timeline back into its column
 *   inside the 7-day week grid first, then slides the card horizontally to the target day.
 */
export function computeWeekDayZoomFrame(
  direction: "week-to-day" | "day-to-week",
  progress: number,
  focusDayKey: string,
  weekDayKey: string,
  fromStart: Date,
  fromEnd: Date,
  toStart: Date,
  toEnd: Date,
  daySideConflict: boolean,
  splitEventKeys: string[],
  overlapLabel?: string,
): WeekDayZoomTransition {
  const p = clamp01(progress);
  let zoomT: number;
  let slideT: number;
  let timeT: number;
  const sameDayZoom = focusDayKey === weekDayKey;

  if (direction === "week-to-day") {
    if (sameDayZoom) {
      slideT = 1;
      zoomT = easeInOutCubic(p);
      timeT = easeOutCubic(p);
    } else {
      slideT = easeOutCubic(clamp01(p / 0.34));
      zoomT = easeInOutCubic(clamp01((p - 0.24) / 0.76));
      timeT = easeOutCubic(p);
    }
  } else {
    if (sameDayZoom) {
      zoomT = 1 - easeInOutCubic(p);
      slideT = 0;
      timeT = easeOutCubic(p);
    } else {
      zoomT = 1 - easeInOutCubic(clamp01(p / 0.68));
      slideT = easeOutCubic(clamp01((p - 0.58) / 0.42));
      timeT = easeOutCubic(p);
    }
  }

  const { visualStartDate, visualEndDate } = interpolateTimeOnDay(
    focusDayKey,
    fromStart,
    fromEnd,
    toStart,
    toEnd,
    timeT,
  );

  return {
    direction,
    zoomT,
    slideT,
    focusDayKey,
    weekDayKey,
    visualStartDate,
    visualEndDate,
    daySideConflict,
    splitEventKeys,
    overlapLabel,
  };
}

function getElapsedHoursOnDay(date: Date, dayStart: Date): number {
  return (date.getTime() - dayStart.getTime()) / 3_600_000;
}

function interpolateTimeOnDay(
  dayKey: string,
  fromStart: Date,
  fromEnd: Date,
  toStart: Date,
  toEnd: Date,
  t: number,
): { visualStartDate: Date; visualEndDate: Date } {
  const fromDayStart = startOfLocalDay(fromStart);
  const toDayStart = startOfLocalDay(toStart);
  const fromStartHr = getElapsedHoursOnDay(fromStart, fromDayStart);
  const fromEndHr = Math.max(fromStartHr + 1 / 60, getElapsedHoursOnDay(fromEnd, fromDayStart));
  const toStartHr = getElapsedHoursOnDay(toStart, toDayStart);
  const toEndHr = Math.max(toStartHr + 1 / 60, getElapsedHoursOnDay(toEnd, toDayStart));
  const interpStartHr = fromStartHr + (toStartHr - fromStartHr) * t;
  const interpEndHr = fromEndHr + (toEndHr - fromEndHr) * t;

  const baseDay = startOfLocalDay(parseDateInput(dayKey, true));
  const baseMs = baseDay.getTime();
  const visualStartDate = new Date(Math.round(baseMs + interpStartHr * 3_600_000));
  const visualEndDate = new Date(Math.round(baseMs + interpEndHr * 3_600_000));
  return { visualStartDate, visualEndDate };
}

/**
 * Smooth intra-day glide for time shifts (±30m), duration changes, or day-page steps in Day View.
 */
export function computeDaySlideFrame(
  progress: number,
  fromStart: Date,
  fromEnd: Date,
  toStart: Date,
  toEnd: Date,
  hasConflict: boolean,
  splitEventKeys: string[],
  overlapLabel?: string,
  pageDir: -1 | 0 | 1 = 0,
): DayLayoutTransition {
  const slideT = easeOutCubic(clamp01(progress));
  const visualStartDate =
    pageDir !== 0
      ? toStart
      : new Date(Math.round(fromStart.getTime() + (toStart.getTime() - fromStart.getTime()) * slideT));
  const visualEndDate =
    pageDir !== 0 ? toEnd : new Date(Math.round(fromEnd.getTime() + (toEnd.getTime() - fromEnd.getTime()) * slideT));

  return {
    splitT: hasConflict ? 1 : 0,
    colorT: hasConflict ? 1 : 0,
    hatchOpacity: hasConflict ? 1 : 0,
    visualStartDate,
    visualEndDate,
    splitEventKeys,
    overlapLabel,
    pageSlideOffsetX: pageDir !== 0 ? pageDir * 34 * (1 - slideT) : 0,
    pageSlideOpacity: pageDir !== 0 ? 0.35 + 0.65 * slideT : 1,
  };
}

/**
 * Smooth intra-week glide for moving across days or times inside 7-day Week View / All-Day Strip.
 */
export function computeWeekSlideFrame(
  progress: number,
  fromDayKey: string,
  toDayKey: string,
  fromStart: Date,
  fromEnd: Date,
  toStart: Date,
  toEnd: Date,
): WeekSlideTransition {
  const slideT = easeOutCubic(clamp01(progress));
  const { visualStartDate, visualEndDate } = interpolateTimeOnDay(toDayKey, fromStart, fromEnd, toStart, toEnd, slideT);
  return {
    fromDayKey,
    toDayKey,
    slideT,
    visualStartDate,
    visualEndDate,
  };
}

/**
 * Smooth intra-month pill glide (same month) or directional calendar page slide (cross-month).
 */
export function computeMonthSlideFrame(progress: number, fromDayKey: string, toDayKey: string): MonthSlideTransition {
  const slideT = easeOutCubic(clamp01(progress));
  const fromMonth = fromDayKey.slice(0, 7);
  const toMonth = toDayKey.slice(0, 7);
  const crossMonthDir: -1 | 0 | 1 = fromMonth === toMonth ? 0 : toMonth > fromMonth ? 1 : -1;
  return {
    fromDayKey,
    toDayKey,
    slideT,
    crossMonthDir,
  };
}

/**
 * Staged 7-day Week <-> Target Month spatial camera morph:
 * - week-to-month: nudges slightly along the week column, then pulls back into the Month grid
 *   while morphing the event card directly into the target date pill and sliding the summary panel in.
 * - month-to-week: glides the target date pill inside the Month grid toward the destination day,
 *   slides the summary panel out, and zooms into the 7-day rolling Week view while blooming the
 *   pill straight into the Week event block.
 */
export function computeWeekMonthMorphFrame(
  direction: "week-to-month" | "month-to-week",
  weekMode: "timed" | "allday",
  progress: number,
  weekDayKey: string,
  monthDayKey: string,
  fromStart: Date,
  fromEnd: Date,
  toStart: Date,
  toEnd: Date,
  monthSideConflict: boolean,
  overlapLabel?: string,
): WeekMonthMorphTransition {
  const p = clamp01(progress);
  let morphT: number;
  let slideT: number;

  if (direction === "week-to-month") {
    slideT = easeOutCubic(clamp01(p / 0.34));
    morphT = easeInOutCubic(clamp01((p - 0.1) / 0.9));
  } else {
    slideT = easeOutCubic(clamp01(p / 0.34));
    morphT = 1 - easeInOutCubic(clamp01((p - 0.14) / 0.86));
  }

  const timeT = easeOutCubic(p);
  const { visualStartDate, visualEndDate } = interpolateTimeOnDay(
    direction === "week-to-month" ? monthDayKey : weekDayKey,
    fromStart,
    fromEnd,
    toStart,
    toEnd,
    timeT,
  );

  return {
    direction,
    weekMode,
    morphT,
    slideT,
    weekDayKey,
    monthDayKey,
    visualStartDate,
    visualEndDate,
    monthSideConflict,
    overlapLabel,
  };
}

/**
 * Spatial Month/Far <-> Single-Day Timeline zoom:
 * Powers pressing Enter to inspect a day from Month/Far, pressing Esc back out,
 * and direct jumps between Month and Today / near-term Conflict.
 */
export function computeMonthDayZoomFrame(
  direction: "month-to-day" | "day-to-month",
  monthVariant: "month" | "far",
  progress: number,
  monthDayKey: string,
  dayKey: string,
  fromStart: Date,
  fromEnd: Date,
  toStart: Date,
  toEnd: Date,
  daySideConflict: boolean,
  splitEventKeys: string[],
  overlapLabel?: string,
  startZoomT?: number,
): MonthDayZoomTransition {
  const p = clamp01(progress);
  const eased = easeInOutCubic(p);
  const fromZoom = startZoomT !== undefined ? clamp01(startZoomT) : direction === "month-to-day" ? 0 : 1;
  const toZoom = direction === "month-to-day" ? 1 : 0;
  const zoomT = fromZoom + (toZoom - fromZoom) * eased;
  const timeT = easeOutCubic(p);
  const { visualStartDate, visualEndDate } = interpolateTimeOnDay(dayKey, fromStart, fromEnd, toStart, toEnd, timeT);

  return {
    direction,
    monthVariant,
    zoomT,
    monthDayKey,
    dayKey,
    visualStartDate,
    visualEndDate,
    daySideConflict,
    splitEventKeys,
    overlapLabel,
  };
}

/**
 * Smooth Target Month <-> 12-Month Horizon morph (shared 560x326 canvas).
 */
export function computeMonthFarMorphFrame(
  direction: "month-to-far" | "far-to-month",
  progress: number,
  fromDayKey: string,
  toDayKey: string,
): MonthFarMorphTransition {
  const p = clamp01(progress);
  const farT = direction === "month-to-far" ? easeInOutCubic(p) : 1 - easeInOutCubic(p);
  const slideT = easeOutCubic(p);
  return {
    direction,
    farT,
    fromDayKey,
    toDayKey,
    slideT,
  };
}

function projectTimedEventOntoDay(
  s: Date,
  e: Date,
  dayDate: Date,
): { sHr: number; eHr: number; spansBefore: boolean; spansAfter: boolean } | null {
  const dayStart = startOfLocalDay(dayDate);
  const dayEnd = addDays(dayStart, 1);
  const dayStartMs = dayStart.getTime();
  const dayEndMs = dayEnd.getTime();
  const sMs = s.getTime();
  const eMs = e.getTime();
  if (eMs <= dayStartMs || sMs >= dayEndMs) return null;
  const spansBefore = sMs < dayStartMs;
  const spansAfter = eMs > dayEndMs;
  const sHr = (Math.max(dayStartMs, sMs) - dayStartMs) / 3_600_000;
  const eHr = (Math.min(dayEndMs, eMs) - dayStartMs) / 3_600_000;
  if (eHr <= sHr) return null;
  return { sHr, eHr, spansBefore, spansAfter };
}

function projectTimedEventWallClockOnDay(
  s: Date,
  e: Date,
  dayDate: Date,
): { sHr: number; eHr: number; spansBefore: boolean; spansAfter: boolean } | null {
  const dayStart = startOfLocalDay(dayDate);
  const dayEnd = addDays(dayStart, 1);
  const dayStartMs = dayStart.getTime();
  const dayEndMs = dayEnd.getTime();
  const sMs = s.getTime();
  const eMs = e.getTime();
  if (eMs <= dayStartMs || sMs >= dayEndMs) return null;
  const spansBefore = sMs < dayStartMs;
  const spansAfter = eMs > dayEndMs;
  const clampedStartMs = Math.max(dayStartMs, sMs);
  const clampedEndMs = Math.min(dayEndMs, eMs);
  if (clampedEndMs <= clampedStartMs) return null;
  const sHr = spansBefore ? 0 : getWallClockHours(s);
  let eHr = eMs >= dayEndMs ? 24 : getWallClockHours(e);
  if (eHr <= sHr) {
    const durationHrs = Math.max(1 / 60, (clampedEndMs - clampedStartMs) / 3_600_000);
    eHr = Math.min(24, sHr + durationHrs);
  }
  return { sHr, eHr, spansBefore, spansAfter };
}

function formatProjectedTimeRange(s: Date, e: Date, spansBefore: boolean, spansAfter: boolean): string {
  if (!spansBefore && !spansAfter) {
    return `${formatCompactTime(s)}–${formatCompactTime(e)}`;
  }
  if (spansBefore && spansAfter) {
    return s.getMonth() === e.getMonth()
      ? `${MONTH_SHORT[s.getMonth()]} ${s.getDate()}–${e.getDate()}`
      : `${MONTH_SHORT[s.getMonth()]} ${s.getDate()}–${MONTH_SHORT[e.getMonth()]} ${e.getDate()}`;
  }
  if (spansBefore) {
    return `Cont.–${formatCompactTime(e)}`;
  }
  return `${formatCompactTime(s)}–cont.`;
}

interface DayExistingLayoutItem {
  key: string;
  ev: ExistingCalendarEvent;
  s: Date;
  e: Date;
  timeLabel: string;
  x: number;
  w: number;
  y1: number;
  h: number;
  y2: number;
  isSplit: boolean;
  isFree: boolean;
  opacity: number;
}

interface ColumnPackable {
  y1: number;
  y2: number;
  h: number;
  x: number;
  w: number;
}

function verticallyOverlapsRect(a: { y1: number; y2: number }, b: { y1: number; y2: number }): boolean {
  return a.y1 < b.y2 - 0.5 && a.y2 > b.y1 + 0.5;
}

/**
 * Partition vertically overlapping items into connected components and assign
 * uniform column widths within each component so staggered chains and
 * simultaneous events never overlap horizontally.
 */
function packConnectedColumns<T extends ColumnPackable>(
  items: T[],
  zoneX: number,
  zoneW: number,
  subGap: number,
): { colCountByItem: Map<T, number>; colIndexByItem: Map<T, number> } {
  const colCountByItem = new Map<T, number>();
  const colIndexByItem = new Map<T, number>();
  if (items.length === 0) return { colCountByItem, colIndexByItem };

  const visited = new Set<T>();
  for (const seed of items) {
    if (visited.has(seed)) continue;
    const comp: T[] = [];
    const queue: T[] = [seed];
    visited.add(seed);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      for (const other of items) {
        if (!visited.has(other) && verticallyOverlapsRect(cur, other)) {
          visited.add(other);
          queue.push(other);
        }
      }
    }

    comp.sort((a, b) => a.y1 - b.y1 || b.h - a.h);
    const localCols = new Map<T, number>();
    let maxCol = 0;
    for (const item of comp) {
      const used = new Set<number>();
      for (const other of comp) {
        if (other === item) continue;
        if (verticallyOverlapsRect(item, other) && localCols.has(other)) {
          used.add(localCols.get(other)!);
        }
      }
      let col = 0;
      while (used.has(col)) col++;
      localCols.set(item, col);
      if (col > maxCol) maxCol = col;
    }

    const colCount = maxCol + 1;
    const effectiveGap = colCount > 1 ? Math.min(subGap, Math.max(1, zoneW / (colCount * 4))) : 0;
    const subW = Math.max(0, (zoneW - effectiveGap * (colCount - 1)) / colCount);
    for (const item of comp) {
      const col = localCols.get(item) ?? 0;
      item.x = zoneX + col * (subW + effectiveGap);
      item.w = subW;
      colCountByItem.set(item, colCount);
      colIndexByItem.set(item, col);
    }
  }

  return { colCountByItem, colIndexByItem };
}

function layoutDayExistingEvents(params: {
  existingEvents: ExistingCalendarEvent[];
  dayDate: Date;
  winStart: number;
  winEnd: number;
  startY: number;
  usableH: number;
  yAtHr: (hr: number) => number;
  laneX: number;
  laneW: number;
  halfW: number;
  gap: number;
  splitT: number;
  splitKeys: Set<string>;
  visualStart: Date;
  visualEnd: Date;
  yNew1: number;
  yNew2: number;
  newX: number;
}): DayExistingLayoutItem[] {
  const {
    existingEvents,
    dayDate,
    winStart,
    winEnd,
    startY,
    usableH,
    yAtHr,
    laneX,
    laneW,
    halfW,
    gap,
    splitT,
    splitKeys,
    visualStart,
    visualEnd,
    yNew1,
    yNew2,
    newX,
  } = params;

  const plotBottom = startY + usableH;
  const visualStartMs = visualStart.getTime();
  const visualEndMs = visualEnd.getTime();
  const items: DayExistingLayoutItem[] = [];

  for (const ev of existingEvents) {
    const key = getExistingEventKey(ev);
    if (ev.isAllDay) {
      if (!isEventBlocking(ev) || !splitKeys.has(key)) continue;
      const iv = getEventOccupiedInterval(ev);
      const dayStartMs = startOfLocalDay(dayDate).getTime();
      const dayEndMs = addDays(startOfLocalDay(dayDate), 1).getTime();
      if (iv.endMs <= dayStartMs || iv.startMs >= dayEndMs) continue;
      items.push({
        key,
        ev,
        s: new Date(iv.startMs),
        e: new Date(iv.endMs),
        timeLabel: "All-day · Busy",
        x: laneX,
        w: laneW,
        y1: startY,
        h: usableH,
        y2: plotBottom,
        isSplit: true,
        isFree: false,
        opacity: 1,
      });
      continue;
    }
    const s = parseDateInput(ev.startDate, false);
    const e = parseDateInput(ev.endDate, false);
    const proj = projectTimedEventOntoDay(s, e, dayDate);
    if (!proj) continue;
    if (proj.eHr <= winStart || proj.sHr >= winEnd) continue;

    const y1 = Math.max(startY, yAtHr(proj.sHr));
    const rawH = Math.max(0, Math.min(plotBottom, yAtHr(proj.eHr)) - y1);
    const h = Math.max(2, Math.min(plotBottom - y1, Math.max(16, rawH)));
    const isFree = !isEventBlocking(ev);
    const overlapsVisualTime = s.getTime() < visualEndMs && e.getTime() > visualStartMs;
    const isSplit = splitKeys.has(key) || (splitT > 0.01 && !isFree && overlapsVisualTime);
    items.push({
      key,
      ev,
      s,
      e,
      timeLabel: formatProjectedTimeRange(s, e, proj.spansBefore, proj.spansAfter),
      x: laneX,
      w: laneW,
      y1,
      h,
      y2: y1 + h,
      isSplit,
      isFree,
      opacity: isFree ? 0.65 : 1,
    });
  }

  items.sort((a, b) => a.y1 - b.y1 || b.h - a.h);

  // Cap short cards strictly above following sequential cards (and plot bottom) without inflating into neighbors.
  for (const item of items) {
    if (item.ev.isAllDay) continue;
    const rawH = Math.max(
      0,
      Math.min(plotBottom, yAtHr(projectTimedEventOntoDay(item.s, item.e, dayDate)!.eHr)) - item.y1,
    );
    const sepGap = rawH < 12 ? 1.0 : 1.5;
    let maxBottom = Math.min(plotBottom, item.y1 + Math.max(16, rawH));
    if (!item.isSplit && item.e.getTime() <= visualStartMs && yNew1 > item.y1) {
      maxBottom = Math.min(maxBottom, yNew1 - sepGap);
    }
    for (const other of items) {
      if (other === item) continue;
      if (item.e.getTime() <= other.s.getTime() && other.y1 > item.y1) {
        maxBottom = Math.min(maxBottom, other.y1 - sepGap);
      }
    }
    item.h = Math.max(2, maxBottom - item.y1);
    item.y2 = item.y1 + item.h;
  }

  // Assign connected-component sub-columns within the left split zone for conflicting existing events.
  const splitItems = items.filter((it) => it.isSplit);
  const leftZoneW = laneW + (halfW - laneW) * splitT;
  const newCardRange = { y1: yNew1, y2: yNew2 };

  // Partition splitItems into connected components so components overlapping the proposed card
  // during a mid-flight split (e.g. stationary blocker arrival) stay strictly left of newX - gap.
  const visitedSplit = new Set<DayExistingLayoutItem>();
  for (const seed of splitItems) {
    if (visitedSplit.has(seed)) continue;
    const comp: DayExistingLayoutItem[] = [];
    const queue: DayExistingLayoutItem[] = [seed];
    visitedSplit.add(seed);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      for (const other of splitItems) {
        if (!visitedSplit.has(other) && verticallyOverlapsRect(cur, other)) {
          visitedSplit.add(other);
          queue.push(other);
        }
      }
    }

    const overlapsNewCard = comp.some((it) => verticallyOverlapsRect(it, newCardRange));
    const maxSafeLeftW = Math.max(0, newX - gap - laneX);
    const compZoneW = overlapsNewCard && splitT < 0.999 ? Math.min(leftZoneW, maxSafeLeftW) : leftZoneW;
    if (compZoneW < 4) {
      for (const it of comp) {
        it.x = laneX;
        it.w = 0;
        it.opacity = 0;
      }
    } else {
      packConnectedColumns(comp, laneX, compZoneW, 4);
      if (overlapsNewCard && splitT < 0.999) {
        const arrivalOp = clamp01(splitT * 1.35);
        for (const it of comp) {
          it.opacity = Math.min(it.opacity, arrivalOp);
        }
      }
    }
  }

  // Place non-conflicting existing events: if one vertically overlaps a split event (e.g. a multi-day
  // spanning event occupying the left column), route it into the right column alongside the new event
  // and pack simultaneous right-side events with connected components!
  const nonSplitItems = items.filter((it) => !it.isSplit);
  const rightSideItems: DayExistingLayoutItem[] = [];
  const fullLaneItems: DayExistingLayoutItem[] = [];
  for (const item of nonSplitItems) {
    if (splitT > 0.01 && splitItems.some((sp) => sp.opacity > 0.01 && verticallyOverlapsRect(item, sp))) {
      rightSideItems.push(item);
    } else {
      fullLaneItems.push(item);
    }
  }

  if (rightSideItems.length > 0) {
    const rightZoneX = laneX + (halfW + gap) * splitT;
    const rightZoneW = laneW + (halfW - laneW) * splitT;
    packConnectedColumns(rightSideItems, rightZoneX, rightZoneW, 4);
  }

  if (fullLaneItems.length > 0) {
    packConnectedColumns(fullLaneItems, laneX, laneW, 6);
  }

  return items;
}

interface DaySceneGeometry {
  axis: TimeAxisWindow;
  winStart: number;
  winEnd: number;
  winSpan: number;
  startY: number;
  usableH: number;
  rowH: number;
  yAtHr: (hr: number) => number;
  laneX: number;
  laneW: number;
  halfW: number;
  gap: number;
  newX: number;
  newW: number;
  yNew1: number;
  newH: number;
  yNew2: number;
  dayExisting: DayExistingLayoutItem[];
}

function computeDaySceneGeometry(params: {
  input: VizInput;
  dayDate: Date;
  visualStart: Date;
  visualEnd: Date;
  splitT: number;
  splitKeys: Set<string>;
  startY?: number;
  usableH?: number;
  laneX?: number;
  laneW?: number;
  gap?: number;
}): DaySceneGeometry {
  const {
    input,
    dayDate,
    visualStart,
    visualEnd,
    splitT,
    splitKeys,
    startY = 70,
    usableH = 208,
    laneX = 64,
    laneW = 560 - 64 - 8,
    gap = 8,
  } = params;

  const axis = computeStableTimeAxis(input.startDate, input.endDate, input.timeAxis, 8);
  const winStart = axis.startHour;
  const winEnd = axis.endHour;
  const winSpan = Math.max(4, winEnd - winStart);
  const rowH = usableH / winSpan;
  const yAtHr = (hr: number) => startY + Math.max(0, Math.min(winSpan, hr - winStart)) * rowH;

  const dayStart = startOfLocalDay(dayDate);
  const dayHrs = getLocalDayDurationHours(dayStart);
  const visProj = projectTimedEventOntoDay(visualStart, visualEnd, dayStart);
  const visStartHr = visProj ? visProj.sHr : Math.max(0, Math.min(dayHrs, getElapsedHoursOnDay(visualStart, dayStart)));
  const visEndHr = visProj
    ? visProj.eHr
    : Math.max(visStartHr + 1 / 60, Math.min(dayHrs, getElapsedHoursOnDay(visualEnd, dayStart)));

  const halfW = (laneW - gap) / 2;
  const newW = laneW + (halfW - laneW) * splitT;
  const newX = laneX + (laneW - newW);
  const plotBottom = startY + usableH;
  const yNew1 = Math.max(startY, Math.min(plotBottom - 2, yAtHr(visStartHr)));
  const rawNewH = Math.max(0, Math.min(plotBottom, yAtHr(visEndHr)) - yNew1);
  let newH = Math.max(2, Math.min(plotBottom - yNew1, Math.max(18, rawNewH)));

  // First pass to know existing event y positions, then cap newH strictly above back-to-back later cards.
  const preliminaryExisting = layoutDayExistingEvents({
    existingEvents: input.existingEvents,
    dayDate,
    winStart,
    winEnd,
    startY,
    usableH,
    yAtHr,
    laneX,
    laneW,
    halfW,
    gap,
    splitT,
    splitKeys,
    visualStart,
    visualEnd,
    yNew1,
    yNew2: yNew1 + newH,
    newX,
  });

  const visualEndMs = visualEnd.getTime();
  const newSepGap = rawNewH < 12 ? 1.0 : 1.5;
  for (const item of preliminaryExisting) {
    if (!item.isSplit && item.s.getTime() >= visualEndMs && item.y1 > yNew1) {
      newH = Math.max(2, Math.min(newH, item.y1 - yNew1 - newSepGap));
    }
  }
  const yNew2 = yNew1 + newH;

  const dayExisting =
    Math.abs(yNew2 - (yNew1 + Math.max(2, Math.min(plotBottom - yNew1, Math.max(18, rawNewH))))) > 0.1
      ? layoutDayExistingEvents({
          existingEvents: input.existingEvents,
          dayDate,
          winStart,
          winEnd,
          startY,
          usableH,
          yAtHr,
          laneX,
          laneW,
          halfW,
          gap,
          splitT,
          splitKeys,
          visualStart,
          visualEnd,
          yNew1,
          yNew2,
          newX,
        })
      : preliminaryExisting;

  return {
    axis,
    winStart,
    winEnd,
    winSpan,
    startY,
    usableH,
    rowH,
    yAtHr,
    laneX,
    laneW,
    halfW,
    gap,
    newX,
    newW,
    yNew1,
    newH,
    yNew2,
    dayExisting,
  };
}

function renderDayCardLabel(params: {
  x: number;
  y1: number;
  w: number;
  h: number;
  title: string;
  timeText: string;
  twoLineSub: string;
  dotColor: string;
  titleColor: string;
  subColor: string;
  titleWeight: number;
  timeWeight?: number;
}): string {
  const { x, y1, w, h, title, timeText, twoLineSub, dotColor, titleColor, subColor, titleWeight, timeWeight } = params;
  if (w < 18 || h < 4) return "";
  if (w < 36 || h < 6.5) {
    return `<circle cx="${(x + Math.min(10, w / 2)).toFixed(1)}" cy="${(y1 + h / 2).toFixed(1)}" r="${Math.min(2.2, h / 3).toFixed(1)}" fill="${dotColor}"/>`;
  }
  const twAttr = timeWeight ? ` font-weight="${timeWeight}"` : "";
  const showRightTime = w >= 112;
  if (h >= 40) {
    const budget = Math.max(4, Math.floor((w - 30) / 7.6));
    const subBudget = Math.max(6, Math.floor((w - 22) / 6.0));
    return `
      <circle cx="${(x + 14).toFixed(1)}" cy="${(y1 + 14).toFixed(1)}" r="3.5" fill="${dotColor}"/>
      <text x="${(x + 24).toFixed(1)}" y="${(y1 + 18).toFixed(1)}" fill="${titleColor}" font-size="11.5" font-weight="${titleWeight}">${escapeXml(truncateVisual(title, budget))}</text>
      <text x="${(x + 14).toFixed(1)}" y="${(y1 + 32).toFixed(1)}" fill="${subColor}" font-size="10"${twAttr}>${escapeXml(truncateVisual(twoLineSub, subBudget))}</text>
    `;
  }
  if (h < 10.5) {
    const budget = Math.max(
      3,
      Math.floor((w - (showRightTime ? 24 : 16)) / 5.4 - (showRightTime ? timeText.length * 0.85 : 0)),
    );
    return `
      <circle cx="${(x + 7).toFixed(1)}" cy="${(y1 + h / 2).toFixed(1)}" r="1.8" fill="${dotColor}"/>
      <text x="${(x + 13).toFixed(1)}" y="${(y1 + h / 2 + 2.4).toFixed(1)}" fill="${titleColor}" font-size="7.6" font-weight="${titleWeight}">${escapeXml(truncateVisual(title, budget))}</text>
      ${showRightTime ? `<text x="${(x + w - 6).toFixed(1)}" y="${(y1 + h / 2 + 2.3).toFixed(1)}" text-anchor="end" fill="${subColor}" font-size="7.2"${twAttr}>${escapeXml(timeText)}</text>` : ""}
    `;
  }
  if (h < 14) {
    const budget = Math.max(
      4,
      Math.floor((w - (showRightTime ? 28 : 20)) / 5.9 - (showRightTime ? timeText.length * 0.9 : 0)),
    );
    return `
      <circle cx="${(x + 10).toFixed(1)}" cy="${(y1 + h / 2).toFixed(1)}" r="2.2" fill="${dotColor}"/>
      <text x="${(x + 17).toFixed(1)}" y="${(y1 + h / 2 + 2.9).toFixed(1)}" fill="${titleColor}" font-size="8.8" font-weight="${titleWeight}">${escapeXml(truncateVisual(title, budget))}</text>
      ${showRightTime ? `<text x="${(x + w - 7).toFixed(1)}" y="${(y1 + h / 2 + 2.7).toFixed(1)}" text-anchor="end" fill="${subColor}" font-size="8.2"${twAttr}>${escapeXml(timeText)}</text>` : ""}
    `;
  }
  if (h < 21) {
    const budget = Math.max(
      4,
      Math.floor((w - (showRightTime ? 32 : 22)) / 6.4 - (showRightTime ? timeText.length * 0.9 : 0)),
    );
    return `
      <circle cx="${(x + 11).toFixed(1)}" cy="${(y1 + h / 2).toFixed(1)}" r="2.6" fill="${dotColor}"/>
      <text x="${(x + 19).toFixed(1)}" y="${(y1 + h / 2 + 3.2).toFixed(1)}" fill="${titleColor}" font-size="9.8" font-weight="${titleWeight}">${escapeXml(truncateVisual(title, budget))}</text>
      ${showRightTime ? `<text x="${(x + w - 8).toFixed(1)}" y="${(y1 + h / 2 + 3).toFixed(1)}" text-anchor="end" fill="${subColor}" font-size="8.8"${twAttr}>${escapeXml(timeText)}</text>` : ""}
    `;
  }
  const budget = Math.max(
    4,
    Math.floor((w - (showRightTime ? 34 : 26)) / 7.2 - (showRightTime ? timeText.length * 0.9 : 0)),
  );
  return `
    <circle cx="${(x + 13).toFixed(1)}" cy="${(y1 + h / 2).toFixed(1)}" r="3.5" fill="${dotColor}"/>
    <text x="${(x + 23).toFixed(1)}" y="${(y1 + h / 2 + 4).toFixed(1)}" fill="${titleColor}" font-size="11.2" font-weight="${titleWeight}">${escapeXml(truncateVisual(title, budget))}</text>
    ${showRightTime ? `<text x="${(x + w - 10).toFixed(1)}" y="${(y1 + h / 2 + 3.5).toFixed(1)}" text-anchor="end" fill="${subColor}" font-size="9.8"${twAttr}>${escapeXml(timeText)}</text>` : ""}
  `;
}

function dayCardRadius(h: number): number {
  return h < 9 ? 2.5 : h < 14 ? 4 : h < 21 ? 5.5 : 8;
}

function buildDayFooter(
  scheduleStatus: ScheduleStatus,
  hasConflict: boolean,
  nextFreeStart: Date | null,
  dayEventCount: number,
  p: Palette,
  accent: string,
  W: number,
  H: number,
): string {
  const footText = hasConflict
    ? nextFreeStart
      ? `Next free slot: ${formatShortTime(nextFreeStart)} (press ⌘S to snap · ⌥↑/↓ ±30m)`
      : "Press ⌥↑ / ⌥↓ to shift ±30m · ⌥←/→ ±1d · ↵ save anyway"
    : scheduleStatus === "loading"
      ? "Checking schedule… · ⌥↑/↓ ±30m · ⌥←/→ ±1d · ↵ save"
      : scheduleStatus === "error"
        ? "Schedule unavailable · ⌥↑/↓ ±30m · ⌥←/→ ±1d · ↵ save"
        : scheduleStatus === "partial"
          ? "Schedule partially loaded · ⌥↑/↓ ±30m · ⌥←/→ ±1d · ↵ save"
          : dayEventCount === 0
            ? "Clear · Open day · ⌥↑/↓ ±30m · ⌥←/→ ±1d · ↵ save"
            : "Clear · No conflicts · ⌥↑/↓ ±30m · ⌥←/→ ±1d · ↵ save";
  const footDotColor =
    !hasConflict && (scheduleStatus === "error" || scheduleStatus === "partial")
      ? p.amber
      : !hasConflict && scheduleStatus === "loading"
        ? p.text3
        : accent;
  return `
    <rect x="4" y="${H - 32}" width="${W - 8}" height="26" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="${H - 19}" r="3.5" fill="${footDotColor}"/>
    <text x="29" y="${H - 15}" fill="${p.text2}" font-size="10.8">${escapeXml(footText)}</text>
  `;
}

function buildMonthFooter(
  isAllDay: boolean,
  scheduleStatus: ScheduleStatus,
  hasConflict: boolean,
  nextFreeStart: Date | null,
  p: Palette,
  accent: string,
  W: number,
  H: number,
): string {
  const footText = isAllDay
    ? scheduleStatus === "loading"
      ? "Checking schedule… · ⌥←/→ ±1d · ⌥↑/↓ ±1wk · ↵ Save"
      : scheduleStatus === "error"
        ? "Schedule unavailable · ⌥←/→ ±1d · ⌥↑/↓ ±1wk · ↵ Save"
        : scheduleStatus === "partial"
          ? "Schedule partially loaded · ⌥←/→ ±1d · ⌥↑/↓ ±1wk · ↵ Save"
          : "⌥←/→ ±1d · ⌥↑/↓ ±1wk · ↵ Save"
    : hasConflict
      ? nextFreeStart
        ? "↵ Inspect Day Conflict · ⌘S Snap Free · ⌥←/→ ±1d · ⌘↵ Save"
        : "↵ Inspect Day Conflict · ⌥←/→ ±1d · ⌥↑/↓ ±1wk · ⌘↵ Save"
      : scheduleStatus === "loading"
        ? "Checking schedule… · ↵ Day View · ⌥←/→ ±1d · ⌘↵ Save"
        : scheduleStatus === "error"
          ? "Schedule unavailable · ↵ Day View · ⌥←/→ ±1d · ⌘↵ Save"
          : scheduleStatus === "partial"
            ? "Schedule partially loaded · ↵ Day View · ⌥←/→ ±1d · ⌘↵ Save"
            : "↵ Day View · ⌥←/→ ±1d · ⌥↑/↓ ±1wk · ⌘↵ Save";
  const footDotColor =
    !hasConflict && (scheduleStatus === "error" || scheduleStatus === "partial")
      ? p.amber
      : !hasConflict && scheduleStatus === "loading"
        ? p.text3
        : accent;
  return `
    <rect x="4" y="${H - 32}" width="${W - 8}" height="26" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="${H - 19}" r="3.5" fill="${footDotColor}"/>
    <text x="29" y="${H - 15}" fill="${p.text2}" font-size="10.8">${escapeXml(footText)}</text>
  `;
}

function renderDayTimelineSvg(
  input: VizInput,
  p: Palette,
  now: Date,
  conflicts: ConflictAnalysis,
  dayEventCount: number,
): string {
  const W = 560;
  const H = 326;
  const hasConflict = conflicts.overlappingTimed.length > 0;
  const tr = input.dayTransition ?? null;

  const splitT = tr ? clamp01(tr.splitT) : hasConflict ? 1 : 0;
  const colorT = tr ? clamp01(tr.colorT) : hasConflict ? 1 : 0;
  const hatchOpacity = tr ? clamp01(tr.hatchOpacity) : hasConflict ? 1 : 0;
  const visualStart = tr ? tr.visualStartDate : input.startDate;
  const visualEnd = tr ? tr.visualEndDate : input.endDate;

  const accent = lerpColor(p.emerald, p.amber, colorT);
  const accentSoft = lerpColor(p.emeraldSoft, p.amberSoft, colorT);
  const accentBorder = lerpColor(p.emeraldBorder, p.amberBorder, colorT);

  const primary = conflicts.overlappingTimed[0];
  const overlapLbl = hasConflict
    ? conflicts.overlappingTimed.length === 1
      ? `${primary.overlapMinutes}m Overlap`
      : `${conflicts.overlappingTimed.length} Overlaps`
    : tr?.overlapLabel;
  const badge =
    hasConflict || (colorT >= 0.5 && overlapLbl)
      ? overlapLbl!
      : formatRelativeBadge(input.startDate, input.endDate, false, now);

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, false, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  const splitKeys = new Set<string>(
    tr ? tr.splitEventKeys : conflicts.overlappingTimed.map((c) => getExistingEventKey(c.event)),
  );
  const geom = computeDaySceneGeometry({
    input,
    dayDate: input.startDate,
    visualStart,
    visualEnd,
    splitT,
    splitKeys,
  });
  const { winStart, winEnd, winSpan, yAtHr, newX, newW, yNew1, newH, yNew2, dayExisting } = geom;

  let lines = "";
  const step = winSpan > 9 ? 2 : 1;
  for (let hr = winStart; hr <= winEnd; hr += step) {
    const y = yAtHr(hr);
    const lbl = formatAxisHourLabel(input.startDate, hr, false);
    lines += `<text x="44" y="${y + 4}" text-anchor="end" fill="${p.text3}" font-size="10.5">${escapeXml(lbl)}</text>`;
    lines += `<line x1="56" y1="${y}" x2="${W - 4}" y2="${y}" stroke="${p.gridLineSoft}"/>`;
  }

  const dayKey = formatLocalDateOnly(input.startDate);
  let clipDefs = "";
  const newCardOverlaps: Array<{ top: number; bot: number }> = [];
  let existingSvg = "";
  let hatchIdx = 0;

  dayExisting.forEach((item) => {
    if (item.opacity <= 0.01 || item.w < 2) return;
    const exTime = item.timeLabel;
    const cardRx = dayCardRadius(item.h);

    const ovTop = Math.max(item.y1, yNew1);
    const ovBot = Math.min(item.y2, yNew2);
    const drawHatch = item.isSplit && hatchOpacity > 0.01 && ovBot > ovTop + 1;
    let hatchRect = "";
    if (drawHatch) {
      const clipId = hatchIdx === 0 ? "cf-clip-ex" : `cf-clip-ex-${hatchIdx}`;
      hatchIdx++;
      clipDefs += `<clipPath id="${clipId}"><rect x="${item.x.toFixed(1)}" y="${item.y1.toFixed(1)}" width="${item.w.toFixed(1)}" height="${item.h.toFixed(1)}" rx="${cardRx}"/></clipPath>`;
      hatchRect = `<rect x="${item.x.toFixed(1)}" y="${ovTop.toFixed(1)}" width="${item.w.toFixed(1)}" height="${(ovBot - ovTop).toFixed(1)}" fill="url(#cf-hatch)" fill-opacity="${hatchOpacity.toFixed(2)}" clip-path="url(#${clipId})"/>`;
      newCardOverlaps.push({ top: ovTop, bot: ovBot });
    }

    const subtitleText = item.isSplit && colorT >= 0.4 ? `Existing · ${exTime}` : exTime;
    const dashAttr = item.isFree ? ' stroke-dasharray="3 2"' : "";
    const inner = `
      <rect x="${item.x.toFixed(1)}" y="${item.y1.toFixed(1)}" width="${item.w.toFixed(1)}" height="${item.h.toFixed(1)}" rx="${cardRx}" fill="${p.ghostBg}"/>
      ${hatchRect}
      <rect x="${item.x.toFixed(1)}" y="${item.y1.toFixed(1)}" width="${item.w.toFixed(1)}" height="${item.h.toFixed(1)}" rx="${cardRx}" fill="none" stroke="${p.ghostBorder}" stroke-width="1.2"${dashAttr}/>
      ${renderDayCardLabel({
        x: item.x,
        y1: item.y1,
        w: item.w,
        h: item.h,
        title: item.ev.title,
        timeText: exTime,
        twoLineSub: subtitleText,
        dotColor: p.text3,
        titleColor: p.text2,
        subColor: p.text3,
        titleWeight: 600,
      })}
    `;
    existingSvg += item.opacity < 0.999 ? `<g opacity="${item.opacity.toFixed(3)}">${inner}</g>` : inner;
  });

  const newRx = dayCardRadius(newH);
  let newHatchRects = "";
  if (newCardOverlaps.length > 0 && hatchOpacity > 0.01) {
    clipDefs += `<clipPath id="cf-clip-new"><rect x="${newX.toFixed(1)}" y="${yNew1.toFixed(1)}" width="${newW.toFixed(1)}" height="${newH.toFixed(1)}" rx="${newRx}"/></clipPath>`;
    newHatchRects = newCardOverlaps
      .map(
        (ov) =>
          `<rect x="${newX.toFixed(1)}" y="${ov.top.toFixed(1)}" width="${newW.toFixed(1)}" height="${(ov.bot - ov.top).toFixed(1)}" fill="url(#cf-hatch)" fill-opacity="${hatchOpacity.toFixed(2)}" clip-path="url(#cf-clip-new)"/>`,
      )
      .join("");
  }

  const defs = `<defs><pattern id="cf-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="${p.amber}" stroke-width="2" stroke-opacity="0.22"/></pattern>${clipDefs}</defs>`;

  const newTime = `${formatCompactTime(input.startDate)}–${formatCompactTime(input.endDate)}`;
  const durLabel = formatDurationLabel(input.startDate, input.endDate, false);
  const newTimeCompact = newW >= 360 ? `${newTime} · ${durLabel}` : newTime;
  const newTwoLineSub = colorT >= 0.4 ? `${newTime} · New` : `${newTime} · ${durLabel}`;

  const newEv = `
    <rect x="${newX.toFixed(1)}" y="${yNew1.toFixed(1)}" width="${newW.toFixed(1)}" height="${newH.toFixed(1)}" rx="${newRx}" fill="${accentSoft}"/>
    ${newHatchRects}
    <rect x="${newX.toFixed(1)}" y="${yNew1.toFixed(1)}" width="${newW.toFixed(1)}" height="${newH.toFixed(1)}" rx="${newRx}" fill="none" stroke="${accentBorder}" stroke-width="1.5"/>
    ${renderDayCardLabel({
      x: newX,
      y1: yNew1,
      w: newW,
      h: newH,
      title: input.title,
      timeText: newTimeCompact,
      twoLineSub: newTwoLineSub,
      dotColor: accent,
      titleColor: p.text,
      subColor: accent,
      titleWeight: 650,
      timeWeight: 600,
    })}
  `;

  let nowLine = "";
  const nowHr = getElapsedHoursOnDay(now, startOfLocalDay(input.startDate));
  if (dayKey === formatLocalDateOnly(now) && nowHr >= winStart && nowHr <= winEnd) {
    const yNow = yAtHr(nowHr);
    const nowLbl = `NOW ${formatCompactTime(now)}`;
    nowLine = `
      <line x1="56" y1="${yNow.toFixed(1)}" x2="${W - 4}" y2="${yNow.toFixed(1)}" stroke="${p.coral}" stroke-width="1.5"/>
      <circle cx="56" cy="${yNow.toFixed(1)}" r="3.5" fill="${p.coral}"/>
      <rect x="${W - 76}" y="${(yNow - 9).toFixed(1)}" width="72" height="18" rx="9" fill="${p.coral}"/>
      <text x="${W - 40}" y="${(yNow + 3.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700">${escapeXml(nowLbl)}</text>
    `;
  }

  const scheduleStatus = input.scheduleStatus ?? "ready";
  const footer = buildDayFooter(scheduleStatus, hasConflict, conflicts.nextFreeStart, dayEventCount, p, accent, W, H);

  const pageOffsetX = tr?.pageSlideOffsetX ?? 0;
  const pageOpacity = tr?.pageSlideOpacity ?? 1;
  const body =
    Math.abs(pageOffsetX) > 0.1 || pageOpacity < 0.999
      ? `<g transform="translate(${pageOffsetX.toFixed(1)}, 0)" opacity="${pageOpacity.toFixed(3)}">${existingSvg}${newEv}${nowLine}</g>`
      : `${existingSvg}${newEv}${nowLine}`;

  return svgWrap(W, H, p, defs + top + lines + body + footer);
}

function renderTimezoneSvg(input: VizInput, p: Palette): string {
  const W = 560;
  const H = 268;
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Local";
  const remoteLabel = input.sourceTimezone || "Remote";
  const remoteSummary = input.sourceTimeSummary || `${remoteLabel} input`;

  const top = svgTopBar(
    W,
    p,
    input.title,
    `Converted from ${remoteLabel} → ${localTz}`,
    "Timezone Shift",
    p.amber,
    p.amberSoft,
    p.amberBorder,
  );

  const cardY = 72;
  const cardH = 132;
  const cardW = 244;
  const rx = W - cardW - 4;

  const leftCard = `
    <rect x="4" y="${cardY}" width="${cardW}" height="${cardH}" rx="12" fill="${p.surface}" stroke="${p.border}"/>
    <text x="20" y="${cardY + 24}" fill="${p.text3}" font-size="9.5" font-weight="650" letter-spacing="0.5">ORIGINAL · ${escapeXml(truncate(remoteLabel.toUpperCase(), 18))}</text>
    <text x="20" y="${cardY + 58}" fill="${p.text}" font-size="15.5" font-weight="700">${escapeXml(truncate(remoteSummary, 24))}</text>
    <text x="20" y="${cardY + 82}" fill="${p.text2}" font-size="11">From your prompt</text>
    <rect x="20" y="${cardY + 98}" width="110" height="20" rx="6" fill="${p.surface2}"/>
    <text x="75" y="${cardY + 112}" text-anchor="middle" fill="${p.text2}" font-size="10">${escapeXml(truncate(remoteLabel, 14))}</text>
  `;

  const localDateStr = `${DOW_SHORT[input.startDate.getDay()]}, ${MONTH_SHORT[input.startDate.getMonth()]} ${input.startDate.getDate()}, ${input.startDate.getFullYear()}`;
  const rightCard = `
    <rect x="${rx}" y="${cardY}" width="${cardW}" height="${cardH}" rx="12" fill="${p.amberSoft}" stroke="${p.amberBorder}" stroke-width="1.5"/>
    <text x="${rx + 16}" y="${cardY + 24}" fill="${p.amber}" font-size="9.5" font-weight="700" letter-spacing="0.5">SAVED AS · LOCAL TIME</text>
    <text x="${rx + 16}" y="${cardY + 56}" fill="${p.text}" font-size="21" font-weight="700">${escapeXml(formatShortTime(input.startDate))}</text>
    <text x="${rx + 16}" y="${cardY + 76}" fill="${p.text}" font-size="12" font-weight="620">${escapeXml(localDateStr)}</text>
    <rect x="${rx + 16}" y="${cardY + 98}" width="136" height="20" rx="6" fill="${p.amber}"/>
    <text x="${rx + 84}" y="${cardY + 112}" text-anchor="middle" fill="#111827" font-size="10" font-weight="700">${escapeXml(truncate(localTz, 20))}</text>
  `;

  const bridgeY = cardY + cardH / 2;
  const bridge = `
    <line x1="${4 + cardW + 8}" y1="${bridgeY}" x2="${rx - 8}" y2="${bridgeY}" stroke="${p.amber}" stroke-width="1.8"/>
    <path d="M${rx - 14} ${bridgeY - 5} L${rx - 8} ${bridgeY} L${rx - 14} ${bridgeY + 5}" fill="none" stroke="${p.amber}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `;

  const isLate = input.startDate.getHours() < 6 || input.startDate.getHours() >= 22;
  const tip = isLate
    ? `Heads up: ${formatShortTime(input.startDate)} local is late/early — double-check AM/PM before saving.`
    : `Duration: ${formatDurationLabel(input.startDate, input.endDate, false)} · Press ↵ to confirm or ⌘E to edit.`;

  const bottomNote = `
    <rect x="4" y="220" width="${W - 8}" height="28" rx="8" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="234" r="3.5" fill="${p.amber}"/>
    <text x="29" y="238" fill="${p.text2}" font-size="10.8">${escapeXml(truncate(tip, 76))}</text>
  `;

  return svgWrap(W, H, p, top + leftCard + rightCard + bridge + bottomNote);
}

function renderOvernightSvg(input: VizInput, p: Palette, conflicts: ConflictAnalysis): string {
  const W = 560;
  const H = 296;
  const hasConflict = conflicts.overlappingTimed.length > 0;
  const primary = conflicts.overlappingTimed[0];
  const dur = formatDurationLabel(input.startDate, input.endDate, false);
  const accent = hasConflict ? p.amber : p.indigo;
  const accentSoft = hasConflict ? p.amberSoft : p.indigoSoft;
  const accentBorder = hasConflict ? p.amberBorder : p.indigoBorder;
  const badge = hasConflict
    ? conflicts.overlappingTimed.length === 1
      ? `${primary.overlapMinutes}m Overlap`
      : `${conflicts.overlappingTimed.length} Overlaps`
    : `${dur} · Overnight`;

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, false, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  const tx = 6;
  const tw = W - 12;
  const ty = 104;
  const th = 96;

  const day0Start = startOfLocalDay(input.startDate);
  const day0Hrs = getLocalDayDurationHours(day0Start);
  const day1Start = addDays(day0Start, 1);
  const day1Hrs = getLocalDayDurationHours(day1Start);
  const totalTwoDayHrs = day0Hrs + day1Hrs;

  const startAbsHr = (input.startDate.getTime() - day0Start.getTime()) / 3_600_000;
  const endAbsHr = Math.max(startAbsHr + 1 / 60, (input.endDate.getTime() - day0Start.getTime()) / 3_600_000);
  const winStart = Math.max(0, Math.floor(startAbsHr) - 2);
  const winEnd = Math.min(totalTwoDayHrs, Math.ceil(endAbsHr) + 2);
  const totalSpan = Math.max(4, winEnd - winStart);
  const xFor = (absHr: number) => tx + ((Math.max(winStart, Math.min(winEnd, absHr)) - winStart) / totalSpan) * tw;

  const midX = xFor(day0Hrs);
  const sDayLbl = `${DOW_UPPER[input.startDate.getDay()]}, ${MONTH_SHORT[input.startDate.getMonth()].toUpperCase()} ${input.startDate.getDate()}`;
  const occEnd = getDraftOccupiedEndDay(input.startDate, input.endDate, false);
  const eDayLbl = `${DOW_UPPER[occEnd.getDay()]}, ${MONTH_SHORT[occEnd.getMonth()].toUpperCase()} ${occEnd.getDate()}`;

  const midLabelX = Math.max(tx + 96, Math.min(tx + tw - 96, midX));
  const backdrop = `
    <rect x="${tx}" y="${ty}" width="${tw}" height="${th}" rx="12" fill="${p.nightBg}" stroke="${p.border}"/>
    <line x1="${midX.toFixed(1)}" y1="${ty - 20}" x2="${midX.toFixed(1)}" y2="${ty + th + 22}" stroke="${accent}" stroke-dasharray="4 4" stroke-opacity="0.7"/>
    <rect x="${(midLabelX - 46).toFixed(1)}" y="${ty - 28}" width="92" height="18" rx="9" fill="${p.surface2}" stroke="${p.border}"/>
    <text x="${midLabelX.toFixed(1)}" y="${ty - 16}" text-anchor="middle" fill="${p.text2}" font-size="9" font-weight="650">12:00 AM · NEXT</text>
    <text x="${tx + 8}" y="${ty - 8}" fill="${p.text2}" font-size="11" font-weight="650">${sDayLbl}</text>
    <text x="${tx + tw - 8}" y="${ty - 8}" text-anchor="end" fill="${p.text2}" font-size="11" font-weight="650">${eDayLbl}</text>
  `;

  let ticks = "";
  const step = totalSpan > 28 ? 6 : totalSpan > 16 ? 4 : totalSpan > 10 ? 3 : 2;
  for (let hr = Math.ceil(winStart / step) * step; hr <= winEnd; hr += step) {
    const x = xFor(hr);
    const lbl =
      hr < day0Hrs ? formatAxisHourLabel(day0Start, hr, false) : formatAxisHourLabel(day1Start, hr - day0Hrs, false);
    ticks += `<line x1="${x.toFixed(1)}" y1="${ty}" x2="${x.toFixed(1)}" y2="${ty + th}" stroke="${p.gridLineSoft}"/>`;
    ticks += `<text x="${x.toFixed(1)}" y="${ty + th + 16}" text-anchor="middle" fill="${p.text3}" font-size="9.5">${escapeXml(lbl)}</text>`;
  }

  let clipDefs = "";
  let blockerSvg = "";
  const overlapSpans: Array<{ x1: number; x2: number }> = [];
  if (hasConflict) {
    const bRowY = ty + 10;
    const bRowH = 30;
    conflicts.overlappingTimed.forEach((c, idx) => {
      const iv = getEventOccupiedInterval(c.event);
      const bsHr = (iv.startMs - day0Start.getTime()) / 3_600_000;
      const beHr = (iv.endMs - day0Start.getTime()) / 3_600_000;
      const bx1 = xFor(bsHr);
      const bx2 = xFor(beHr);
      const bw = Math.max(4, bx2 - bx1);
      const ovX1 = Math.max(bx1, xFor(startAbsHr));
      const ovX2 = Math.min(bx1 + bw, xFor(endAbsHr));
      if (ovX2 > ovX1 + 1) {
        overlapSpans.push({ x1: ovX1, x2: ovX2 });
      }
      const cid = `ov-clip-ex-${idx}`;
      clipDefs += `<clipPath id="${cid}"><rect x="${bx1.toFixed(1)}" y="${bRowY}" width="${bw.toFixed(1)}" height="${bRowH}" rx="7"/></clipPath>`;
      const bTextBudget = Math.max(6, Math.floor((bw - 14) / 6.2));
      const labelCenterX = Math.max(tx + 54, Math.min(tx + tw - 54, bx1 + bw / 2));
      blockerSvg += `
        <rect x="${bx1.toFixed(1)}" y="${bRowY}" width="${bw.toFixed(1)}" height="${bRowH}" rx="7" fill="${p.ghostBg}"/>
        ${ovX2 > ovX1 + 1 ? `<rect x="${ovX1.toFixed(1)}" y="${bRowY}" width="${(ovX2 - ovX1).toFixed(1)}" height="${bRowH}" fill="url(#cf-hatch)" clip-path="url(#${cid})"/>` : ""}
        <rect x="${bx1.toFixed(1)}" y="${bRowY}" width="${bw.toFixed(1)}" height="${bRowH}" rx="7" fill="none" stroke="${p.ghostBorder}" stroke-width="1.2"/>
        ${bw >= 64 ? `<text x="${(bx1 + bw / 2).toFixed(1)}" y="${bRowY + 19}" text-anchor="middle" fill="${p.text2}" font-size="10" font-weight="600">${escapeXml(truncateVisual(c.event.title, bTextBudget))}</text>` : idx === 0 ? `<text x="${labelCenterX.toFixed(1)}" y="${bRowY + 19}" text-anchor="middle" fill="${p.text2}" font-size="9.5" font-weight="600">${escapeXml(truncateVisual(c.event.title, 18))}</text>` : ""}
      `;
    });
  }

  const x1 = xFor(startAbsHr);
  const x2 = xFor(endAbsHr);
  const barW = Math.max(4, Math.min(tx + tw - x1, x2 - x1));
  const barY = hasConflict ? ty + 48 : ty + 20;
  const barH = hasConflict ? 38 : 50;
  const barRx = barW < 14 ? 3 : 10;

  let barHatch = "";
  if (hasConflict && overlapSpans.length > 0) {
    clipDefs += `<clipPath id="ov-clip-new"><rect x="${x1.toFixed(1)}" y="${barY}" width="${barW.toFixed(1)}" height="${barH}" rx="${barRx}"/></clipPath>`;
    barHatch = overlapSpans
      .map(
        (sp) =>
          `<rect x="${sp.x1.toFixed(1)}" y="${barY}" width="${(sp.x2 - sp.x1).toFixed(1)}" height="${barH}" fill="url(#cf-hatch)" clip-path="url(#ov-clip-new)"/>`,
      )
      .join("");
  }

  const timeRangeText = `${formatShortTime(input.startDate)} → ${formatShortTime(input.endDate)}`;
  let barLabel = "";
  if (barW >= 120) {
    const cx = x1 + barW / 2;
    const budget = Math.max(8, Math.floor((barW - 24) / 7.2));
    barLabel = `
      <circle cx="${(x1 + 12).toFixed(1)}" cy="${(barY + barH / 2).toFixed(1)}" r="3.8" fill="${accent}"/>
      <text x="${cx.toFixed(1)}" y="${(barY + barH / 2 - 2).toFixed(1)}" text-anchor="middle" fill="${p.text}" font-size="11.5" font-weight="650">${escapeXml(truncateVisual(input.title, budget))}</text>
      <text x="${cx.toFixed(1)}" y="${(barY + barH / 2 + 12).toFixed(1)}" text-anchor="middle" fill="${accent}" font-size="10" font-weight="600">${escapeXml(timeRangeText)}</text>
    `;
  } else {
    // True-width narrow overnight bar (e.g. 23:59 -> 00:01) with a centered adjacent callout so we never inflate bar width.
    const cx = Math.max(tx + 92, Math.min(tx + tw - 92, x1 + barW / 2));
    barLabel = `
      <text x="${cx.toFixed(1)}" y="${(barY + barH / 2 - 2).toFixed(1)}" text-anchor="middle" fill="${p.text}" font-size="11" font-weight="650">${escapeXml(truncateVisual(input.title, 22))}</text>
      <text x="${cx.toFixed(1)}" y="${(barY + barH / 2 + 11).toFixed(1)}" text-anchor="middle" fill="${accent}" font-size="9.5" font-weight="600">${escapeXml(timeRangeText)}</text>
    `;
  }

  const bar = `
    <rect x="${x1.toFixed(1)}" y="${barY}" width="${barW.toFixed(1)}" height="${barH}" rx="${barRx}" fill="${accentSoft}"/>
    ${barHatch}
    <rect x="${x1.toFixed(1)}" y="${barY}" width="${barW.toFixed(1)}" height="${barH}" rx="${barRx}" fill="none" stroke="${accentBorder}" stroke-width="1.5"/>
    ${barLabel}
  `;

  const scheduleStatus = input.scheduleStatus ?? "ready";
  const footText = hasConflict
    ? `Overlaps ${truncateVisual(primary.event.title, 22)} (${primary.overlapMinutes}m) · ⌥↑/↓ ±30m · ↵ save anyway`
    : scheduleStatus === "loading"
      ? "Checking schedule… · ⌥↑/↓ ±30m · ⌥←/→ ±1d · ↵ save"
      : scheduleStatus === "error"
        ? "Schedule unavailable · ⌥↑/↓ ±30m · ⌥←/→ ±1d · ↵ save"
        : scheduleStatus === "partial"
          ? "Schedule partially loaded · ⌥↑/↓ ±30m · ⌥←/→ ±1d · ↵ save"
          : `Clear overnight span (${dur}) · ⌥↑/↓ ±30m · ⌥←/→ ±1d · ↵ save`;
  const footDotColor =
    !hasConflict && (scheduleStatus === "error" || scheduleStatus === "partial")
      ? p.amber
      : !hasConflict && scheduleStatus === "loading"
        ? p.text3
        : accent;
  const footer = `
    <rect x="4" y="${H - 30}" width="${W - 8}" height="24" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="${H - 18}" r="3.5" fill="${footDotColor}"/>
    <text x="29" y="${H - 14}" fill="${p.text2}" font-size="10.5">${escapeXml(footText)}</text>
  `;

  const defs = `<defs><pattern id="cf-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="${p.amber}" stroke-width="2" stroke-opacity="0.22"/></pattern>${clipDefs}</defs>`;
  return svgWrap(W, H, p, defs + top + backdrop + ticks + blockerSvg + bar + footer);
}

interface WeekTimedGhostItem {
  key: string;
  ev: ExistingCalendarEvent;
  dayIdx: number;
  x: number;
  w: number;
  y1: number;
  h: number;
  y2: number;
  hiddenByOverflow: boolean;
}

interface WeekTimedGhostOverflow {
  dayIdx: number;
  x: number;
  y: number;
  count: number;
}

function layoutWeekTimedGhosts(params: {
  existingEvents: ExistingCalendarEvent[];
  days: Array<{ date: Date }>;
  winStart: number;
  winSpan: number;
  gridTop: number;
  usableH: number;
  yAt: (hr: number) => number;
  colX: (dayIdx: number) => number;
  colW: number;
}): { items: WeekTimedGhostItem[]; overflows: WeekTimedGhostOverflow[] } {
  const { existingEvents, days, winStart, winSpan, gridTop, usableH, yAt, colX, colW } = params;
  const plotBottom = gridTop + usableH;
  const winEnd = winStart + winSpan;
  const allItems: WeekTimedGhostItem[] = [];
  const overflows: WeekTimedGhostOverflow[] = [];

  for (let dayIdx = 0; dayIdx < days.length; dayIdx++) {
    const dayDate = days[dayIdx].date;
    const colItems: Array<WeekTimedGhostItem & { sMs: number; eMs: number }> = [];

    for (const ev of existingEvents) {
      if (ev.isAllDay) continue;
      const s = parseDateInput(ev.startDate, false);
      const e = parseDateInput(ev.endDate, false);
      const proj = projectTimedEventWallClockOnDay(s, e, dayDate);
      if (!proj) continue;
      if (proj.eHr <= winStart || proj.sHr >= winEnd) continue;

      const y1 = Math.max(gridTop, Math.min(plotBottom - 4, yAt(proj.sHr) + 1));
      const rawY2 = Math.min(plotBottom - 1, yAt(proj.eHr) - 1);
      const rawH = Math.max(0, rawY2 - y1);
      const h = Math.max(4, Math.min(plotBottom - y1, Math.max(12, rawH)));
      colItems.push({
        key: getExistingEventKey(ev),
        ev,
        dayIdx,
        x: colX(dayIdx) + 4,
        w: Math.max(4, colW - 8),
        y1,
        h,
        y2: y1 + h,
        hiddenByOverflow: false,
        sMs: s.getTime(),
        eMs: e.getTime(),
      });
    }

    if (colItems.length === 0) continue;
    colItems.sort((a, b) => a.y1 - b.y1 || b.h - a.h);

    // Prevent minimum-height ghosts from colliding with back-to-back sequential ghosts in the same day column.
    for (const item of colItems) {
      let maxBottom = item.y2;
      for (const other of colItems) {
        if (other === item) continue;
        if (item.eMs <= other.sMs && other.y1 > item.y1) {
          maxBottom = Math.min(maxBottom, other.y1 - 1);
        }
      }
      item.h = Math.max(3, Math.min(plotBottom - item.y1, maxBottom - item.y1));
      item.y2 = item.y1 + item.h;
    }

    const zoneX = colX(dayIdx) + 4;
    const zoneW = Math.max(6, colW - 8);
    const { colCountByItem, colIndexByItem } = packConnectedColumns(colItems, zoneX, zoneW, 2);

    // Cap visible columns at 2 in narrow Week columns and emit a compact +N overflow badge.
    const overflowClusters = new Map<number, { count: number; y: number }>();
    for (const item of colItems) {
      const colCount = colCountByItem.get(item) ?? 1;
      const colIdx = colIndexByItem.get(item) ?? 0;
      if (colCount > 2) {
        const subGap = 2;
        const twoColW = Math.max(4, (zoneW - subGap) / 2);
        if (colIdx < 2) {
          item.x = zoneX + colIdx * (twoColW + subGap);
          item.w = twoColW;
        } else {
          item.hiddenByOverflow = true;
          const bucketY = Math.round(item.y1 / 16) * 16;
          const prev = overflowClusters.get(bucketY);
          if (prev) {
            prev.count += 1;
          } else {
            overflowClusters.set(bucketY, { count: 1, y: Math.min(plotBottom - 10, item.y1 + 9) });
          }
        }
      }
      if (!item.hiddenByOverflow) {
        allItems.push(item);
      }
    }

    for (const ov of overflowClusters.values()) {
      overflows.push({
        dayIdx,
        x: zoneX + zoneW - 2,
        y: ov.y,
        count: ov.count,
      });
    }
  }

  return { items: allItems, overflows };
}

function renderWeekTimedGhostsSvg(
  layout: { items: WeekTimedGhostItem[]; overflows: WeekTimedGhostOverflow[] },
  p: Palette,
): string {
  let out = "";
  for (const item of layout.items) {
    const rx = item.h < 10 ? 2.5 : 5;
    out += `<rect x="${item.x.toFixed(1)}" y="${item.y1.toFixed(1)}" width="${item.w.toFixed(1)}" height="${item.h.toFixed(1)}" rx="${rx}" fill="${p.ghostBg}" stroke="${p.ghostBorder}"/>`;
    if (item.h >= 16 && item.w >= 24) {
      const charBudget = Math.max(3, Math.floor((item.w - 8) / 5.4));
      out += `<text x="${(item.x + 4).toFixed(1)}" y="${(item.y1 + 11.5).toFixed(1)}" fill="${p.ghostText}" font-size="8.4">${escapeXml(truncateVisual(item.ev.title, charBudget))}</text>`;
    }
  }
  for (const ov of layout.overflows) {
    out += `<text x="${ov.x.toFixed(1)}" y="${ov.y.toFixed(1)}" text-anchor="end" fill="${p.text3}" font-size="7.8" font-weight="700">+${ov.count}</text>`;
  }
  return out;
}

function computeClampedWeekTargetRect(
  visualStart: Date,
  visualEnd: Date,
  dayDate: Date,
  winStart: number,
  winSpan: number,
  gridTop: number,
  usableH: number,
): { fy: number; fh: number } {
  const plotBottom = gridTop + usableH;
  const rowH = usableH / winSpan;
  const dayStart = startOfLocalDay(dayDate);
  const proj = projectTimedEventWallClockOnDay(visualStart, visualEnd, dayStart);
  const evStartHr = proj ? proj.sHr : getWallClockHours(visualStart);
  const evEndHr = proj ? proj.eHr : Math.max(evStartHr + 1 / 60, getWallClockHours(visualEnd));
  const rawFy = Math.max(gridTop, gridTop + (evStartHr - winStart) * rowH);
  const naturalH = Math.max(12, (evEndHr - evStartHr) * rowH);
  const desiredH = Math.min(usableH, Math.max(22, naturalH));
  const fy = Math.max(gridTop, Math.min(rawFy, plotBottom - Math.min(desiredH, 16)));
  const fh = Math.max(8, Math.min(plotBottom - fy, desiredH));
  return { fy, fh };
}

function renderWeekTimedSvg(input: VizInput, p: Palette, now: Date): string {
  const W = 560;
  const H = 326;
  const badge = formatRelativeBadge(input.startDate, input.endDate, false, now);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, false, input.calendarTitle),
    badge,
    p.blue,
    p.blueSoft,
    p.blueBorder,
  );

  // Rolling 7-day window starting on Today for upcoming events (no wasted past days)
  const windowOrigin = computeRollingWeekOrigin(input.startDate, now);

  const todayKey = formatLocalDateOnly(now);
  const targetKey = formatLocalDateOnly(input.startDate);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(windowOrigin, i);
    const key = formatLocalDateOnly(d);
    return {
      date: d,
      key,
      dow: DOW_UPPER[d.getDay()],
      num: d.getDate(),
      today: key === todayKey,
      target: key === targetKey,
      wknd: d.getDay() === 0 || d.getDay() === 6,
    };
  });

  const leftPad = 36;
  const rightPad = 4;
  const colW = (W - leftPad - rightPad) / 7;
  const hdrY = 66;
  const gridTop = 100;
  const usableH = 208;
  const plotBottom = gridTop + usableH;
  const ws = input.weekSlide ?? null;
  const visualStart = ws ? ws.visualStartDate : input.startDate;
  const visualEnd = ws ? ws.visualEndDate : input.endDate;
  const axis = computeWeekWallClockTimeAxis(input.startDate, input.endDate, input.timeAxis, 8);
  const winStart = axis.startHour;
  const winSpan = Math.max(4, axis.endHour - axis.startHour);
  const rowH = usableH / winSpan;
  const yAt = (hr: number) => gridTop + (hr - winStart) * rowH;

  const targetCol = Math.max(
    0,
    days.findIndex((d) => d.target),
  );
  const slideT = ws ? clamp01(ws.slideT) : 1;
  const fromDate = ws ? parseDateInput(ws.fromDayKey, true) : input.startDate;
  const fromOrigin = ws ? computeRollingWeekOrigin(fromDate, now) : windowOrigin;
  const originShiftCols = diffCalendarDays(fromOrigin, windowOrigin);
  // If the rolling week origin shifted (e.g. -2d -> -1d), slide the grid horizontally while keeping
  // the active column strictly inside [0..6] rather than starting at col = -1.
  const gridShiftX = ws && originShiftCols !== 0 && slideT < 0.999 ? originShiftCols * colW * (1 - slideT) : 0;
  const fromColInDisplay = ws
    ? originShiftCols !== 0
      ? Math.max(0, Math.min(6, diffCalendarDays(fromOrigin, fromDate)))
      : Math.max(0, Math.min(6, diffCalendarDays(windowOrigin, fromDate)))
    : targetCol;
  const activeColFloat = ws ? fromColInDisplay + (targetCol - fromColInDisplay) * slideT : targetCol;

  let cols = "";
  const activeColX = leftPad + activeColFloat * colW;
  cols += `<rect x="${(activeColX + 2).toFixed(1)}" y="${hdrY - 4}" width="${(colW - 4).toFixed(1)}" height="${plotBottom - hdrY + 8}" rx="8" fill="${p.blueSoft}" fill-opacity="0.36"/>`;

  days.forEach((day, idx) => {
    const x = leftPad + idx * colW;
    const isHighlightCol = Math.abs(idx - activeColFloat) < 0.45;
    if (!isHighlightCol && day.wknd) {
      cols += `<rect x="${(x + 2).toFixed(1)}" y="${gridTop}" width="${(colW - 4).toFixed(1)}" height="${usableH}" rx="6" fill="${p.weekendBg}"/>`;
    }
    cols += `<text x="${(x + colW / 2).toFixed(1)}" y="${hdrY + 8}" text-anchor="middle" fill="${isHighlightCol ? p.blue : p.text3}" font-size="9.5" font-weight="650">${day.dow}</text>`;
    if (isHighlightCol) {
      cols += `<circle cx="${(x + colW / 2).toFixed(1)}" cy="${hdrY + 22}" r="10" fill="${p.blue}"/>`;
      cols += `<text x="${(x + colW / 2).toFixed(1)}" y="${hdrY + 26}" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700">${day.num}</text>`;
    } else if (day.today) {
      cols += `<circle cx="${(x + colW / 2).toFixed(1)}" cy="${hdrY + 22}" r="10" fill="${p.todayBg}" stroke="${p.todayRing}" stroke-width="1"/>`;
      cols += `<text x="${(x + colW / 2).toFixed(1)}" y="${hdrY + 26}" text-anchor="middle" fill="${p.coral}" font-size="11" font-weight="700">${day.num}</text>`;
    } else {
      cols += `<text x="${(x + colW / 2).toFixed(1)}" y="${hdrY + 26}" text-anchor="middle" fill="${p.text2}" font-size="11.5" font-weight="550">${day.num}</text>`;
    }
    if (idx > 0) {
      cols += `<line x1="${x.toFixed(1)}" y1="${gridTop}" x2="${x.toFixed(1)}" y2="${plotBottom}" stroke="${p.gridLineSoft}"/>`;
    }
  });

  let hours = "";
  for (let i = 0; i <= winSpan; i++) {
    const hr = winStart + i;
    const y = gridTop + i * rowH;
    const lbl = formatWallClockHourLabel(hr, true);
    hours += `<text x="${leftPad - 8}" y="${y + 4}" text-anchor="end" fill="${p.text3}" font-size="9.5">${escapeXml(lbl)}</text>`;
    hours += `<line x1="${leftPad}" y1="${y}" x2="${W - rightPad}" y2="${y}" stroke="${p.gridLineSoft}"/>`;
  }

  const ghostLayout = layoutWeekTimedGhosts({
    existingEvents: input.existingEvents,
    days,
    winStart,
    winSpan,
    gridTop,
    usableH,
    yAt,
    colX: (colIdx) => leftPad + colIdx * colW,
    colW,
  });
  const ghosts = renderWeekTimedGhostsSvg(ghostLayout, p);

  const fx = activeColX + 3;
  const { fy, fh } = computeClampedWeekTargetRect(
    visualStart,
    visualEnd,
    input.startDate,
    winStart,
    winSpan,
    gridTop,
    usableH,
  );
  const showSecondLine = fh >= 23;
  const targetEv = `
    <rect x="${fx.toFixed(1)}" y="${fy.toFixed(1)}" width="${(colW - 6).toFixed(1)}" height="${fh.toFixed(1)}" rx="6" fill="${p.blue}" fill-opacity="0.94"/>
    <text x="${(fx + 6).toFixed(1)}" y="${(fy + (showSecondLine ? 12.5 : fh / 2 + 3)).toFixed(1)}" fill="#ffffff" font-size="9.2" font-weight="700">${escapeXml(truncateVisual(input.title, 8))}</text>
    ${showSecondLine ? `<text x="${(fx + 6).toFixed(1)}" y="${(fy + 22.5).toFixed(1)}" fill="rgba(255,255,255,0.9)" font-size="8.1">${formatCompactTime(input.startDate)}</text>` : ""}
  `;

  const defs = `<defs><clipPath id="wk-grid-clip"><rect x="${leftPad}" y="${hdrY - 6}" width="${W - leftPad - rightPad}" height="${plotBottom - hdrY + 12}"/></clipPath><clipPath id="wk-plot-clip"><rect x="${leftPad}" y="${gridTop}" width="${W - leftPad - rightPad}" height="${usableH}"/></clipPath></defs>`;
  const shiftedCols =
    Math.abs(gridShiftX) > 0.2
      ? `<g clip-path="url(#wk-grid-clip)"><g transform="translate(${gridShiftX.toFixed(1)}, 0)">${cols}</g></g>`
      : cols;
  const shiftedGhosts =
    Math.abs(gridShiftX) > 0.2
      ? `<g clip-path="url(#wk-plot-clip)"><g transform="translate(${gridShiftX.toFixed(1)}, 0)">${ghosts}</g>${targetEv}</g>`
      : `<g clip-path="url(#wk-plot-clip)">${ghosts}${targetEv}</g>`;

  return svgWrap(W, H, p, defs + top + shiftedCols + hours + shiftedGhosts);
}

function renderWeekDayZoomSvg(
  input: VizInput,
  p: Palette,
  now: Date,
  conflicts: ConflictAnalysis,
  dayEventCount: number,
  zoom: WeekDayZoomTransition,
): string {
  const W = 560;
  const H = 326;
  const zoomT = clamp01(zoom.zoomT);

  const dayAccent = zoom.daySideConflict ? p.amber : p.emerald;
  const dayAccentSoft = zoom.daySideConflict ? p.amberSoft : p.emeraldSoft;
  const dayAccentBorder = zoom.daySideConflict ? p.amberBorder : p.emeraldBorder;

  const accent = lerpColor(p.blue, dayAccent, zoomT);
  const accentSoft = lerpColor(p.blueSoft, dayAccentSoft, zoomT);
  const accentBorder = lerpColor(p.blueBorder, dayAccentBorder, zoomT);

  const badge =
    zoom.daySideConflict && zoomT >= 0.5 && zoom.overlapLabel
      ? zoom.overlapLabel
      : formatRelativeBadge(input.startDate, input.endDate, false, now);

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, false, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  // Anchor the 7-day strip using the week-side date so columns match renderWeekTimedSvg identically.
  const weekDate = parseDateInput(zoom.weekDayKey, true);
  const focusDate = parseDateInput(zoom.focusDayKey, true);
  const windowOrigin = computeRollingWeekOrigin(weekDate, now);

  const todayKey = formatLocalDateOnly(now);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(windowOrigin, i);
    const key = formatLocalDateOnly(d);
    return {
      date: d,
      key,
      dow: DOW_UPPER[d.getDay()],
      num: d.getDate(),
      today: key === todayKey,
      wknd: d.getDay() === 0 || d.getDay() === 6,
    };
  });

  const focusColRaw = days.findIndex((d) => d.key === zoom.focusDayKey);
  const weekColRaw = days.findIndex((d) => d.key === zoom.weekDayKey);
  const focusCol = focusColRaw >= 0 ? focusColRaw : diffCalendarDays(windowOrigin, focusDate);
  const weekCol = weekColRaw >= 0 ? weekColRaw : focusCol;

  const activeColFloat =
    zoom.direction === "week-to-day"
      ? weekCol + (focusCol - weekCol) * zoom.slideT
      : focusCol + (weekCol - focusCol) * zoom.slideT;

  const weekLeft = 36;
  const rightPad = 4;
  const weekColW = (W - weekLeft - rightPad) / 7;
  const dayLaneX = 64;
  const dayLaneW = W - dayLaneX - 8;

  const focusX = weekLeft + focusCol * weekColW + (dayLaneX - (weekLeft + focusCol * weekColW)) * zoomT;
  const focusW = weekColW + (dayLaneW - weekColW) * zoomT;
  const colX = (idx: number) => focusX + (idx - focusCol) * focusW;

  const chartLeft = weekLeft + (56 - weekLeft) * zoomT;
  const hourLabelX = 28 + (44 - 28) * zoomT;
  const hdrY = 66 - zoomT * 14;
  const gridTop = 100 + (70 - 100) * zoomT;
  const usableH = 208;

  const splitKeys = new Set(zoom.splitEventKeys);
  const dayGeom = computeDaySceneGeometry({
    input,
    dayDate: focusDate,
    visualStart: zoom.visualStartDate,
    visualEnd: zoom.visualEndDate,
    splitT: zoom.daySideConflict ? 1 : 0,
    splitKeys: zoom.daySideConflict ? splitKeys : new Set<string>(),
    startY: 70,
    usableH,
    laneX: dayLaneX,
    laneW: dayLaneW,
  });

  const winStart = dayGeom.winStart;
  const winSpan = dayGeom.winSpan;
  const rowH = usableH / winSpan;
  const yAtHr = (hr: number) => gridTop + Math.max(0, Math.min(winSpan, hr - winStart)) * rowH;

  const weekAxis = computeWeekWallClockTimeAxis(zoom.visualStartDate, zoom.visualEndDate, input.timeAxis, 8);
  const weekWinStart = weekAxis.startHour;
  const weekWinSpan = Math.max(4, weekAxis.endHour - weekAxis.startHour);
  const weekRowH = usableH / weekWinSpan;

  const shortHrOp = clamp01((0.55 - zoomT) / 0.25);
  const longHrOp = clamp01((zoomT - 0.42) / 0.25);
  let hours = "";
  const fontSize = (9.5 + zoomT).toFixed(1);
  if (shortHrOp > 0.01) {
    for (let i = 0; i <= weekWinSpan; i++) {
      const hr = weekWinStart + i;
      const y = gridTop + i * weekRowH;
      const shortLbl = formatWallClockHourLabel(hr, true);
      hours += `<text x="${hourLabelX.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${p.text3}" fill-opacity="${shortHrOp.toFixed(3)}" font-size="${fontSize}">${escapeXml(shortLbl)}</text>`;
    }
  }
  for (let i = 0; i <= winSpan; i++) {
    const hr = winStart + i;
    const y = gridTop + i * rowH;
    if (longHrOp > 0.01) {
      const longLbl = formatAxisHourLabel(focusDate, hr, false);
      hours += `<text x="${hourLabelX.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${p.text3}" fill-opacity="${longHrOp.toFixed(3)}" font-size="${fontSize}">${escapeXml(longLbl)}</text>`;
    }
    hours += `<line x1="${chartLeft.toFixed(1)}" y1="${y.toFixed(1)}" x2="${W - rightPad}" y2="${y.toFixed(1)}" stroke="${p.gridLineSoft}"/>`;
  }

  const hdrOpacity = clamp01(1 - zoomT * 1.75);
  const siblingOpacity = clamp01(1 - zoomT * 1.45);
  const dayChromeOpacity = clamp01((zoomT - 0.45) / 0.55);

  let cols = "";
  if (hdrOpacity > 0.01) {
    const activeHighlightX = focusX + (activeColFloat - focusCol) * focusW;
    cols += `<rect x="${(activeHighlightX + 2).toFixed(1)}" y="${(hdrY - 4).toFixed(1)}" width="${Math.max(4, focusW - 4).toFixed(1)}" height="${(H - hdrY - 10).toFixed(1)}" rx="8" fill="${p.blueSoft}" fill-opacity="${(0.36 * hdrOpacity).toFixed(3)}"/>`;
  }

  days.forEach((day, idx) => {
    const x = colX(idx);
    const isFocus = idx === focusCol;
    const colOpacity = isFocus ? hdrOpacity : siblingOpacity;
    if (colOpacity <= 0.01) return;
    if (x + focusW < chartLeft - 4 || x > W + 4) return;

    if (!isFocus && day.wknd) {
      cols += `<rect x="${(x + 2).toFixed(1)}" y="${gridTop.toFixed(1)}" width="${Math.max(4, focusW - 4).toFixed(1)}" height="${usableH}" rx="6" fill="${p.weekendBg}" fill-opacity="${siblingOpacity.toFixed(3)}"/>`;
    }
    if (idx > 0 && siblingOpacity > 0.01) {
      cols += `<line x1="${x.toFixed(1)}" y1="${gridTop.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(gridTop + usableH).toFixed(1)}" stroke="${p.gridLineSoft}" stroke-opacity="${siblingOpacity.toFixed(3)}"/>`;
    }
    if (hdrOpacity > 0.01) {
      const isHighlightCol = Math.abs(idx - activeColFloat) < 0.45;
      const cx = x + focusW / 2;
      cols += `<g opacity="${hdrOpacity.toFixed(3)}">`;
      cols += `<text x="${cx.toFixed(1)}" y="${(hdrY + 8).toFixed(1)}" text-anchor="middle" fill="${isHighlightCol ? p.blue : p.text3}" font-size="9.5" font-weight="650">${day.dow}</text>`;
      if (isHighlightCol) {
        cols += `<circle cx="${cx.toFixed(1)}" cy="${(hdrY + 22).toFixed(1)}" r="10" fill="${p.blue}"/>`;
        cols += `<text x="${cx.toFixed(1)}" y="${(hdrY + 26).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700">${day.num}</text>`;
      } else if (day.today) {
        cols += `<circle cx="${cx.toFixed(1)}" cy="${(hdrY + 22).toFixed(1)}" r="10" fill="${p.todayBg}" stroke="${p.todayRing}" stroke-width="1"/>`;
        cols += `<text x="${cx.toFixed(1)}" y="${(hdrY + 26).toFixed(1)}" text-anchor="middle" fill="${p.coral}" font-size="11" font-weight="700">${day.num}</text>`;
      } else {
        cols += `<text x="${cx.toFixed(1)}" y="${(hdrY + 26).toFixed(1)}" text-anchor="middle" fill="${p.text2}" font-size="11.5" font-weight="550">${day.num}</text>`;
      }
      cols += `</g>`;
    }
  });

  // Interpolate the proposed card directly between its exact Week rect and exact Day rect (P2 #12).
  const weekTargetRect = computeClampedWeekTargetRect(
    zoom.visualStartDate,
    zoom.visualEndDate,
    focusDate,
    weekWinStart,
    weekWinSpan,
    100,
    usableH,
  );
  const weekCardX = weekLeft + activeColFloat * weekColW + 3;
  const weekCardW = weekColW - 6;
  const cardX = weekCardX + (dayGeom.newX - weekCardX) * zoomT;
  const cardW = weekCardW + (dayGeom.newW - weekCardW) * zoomT;
  const fy = weekTargetRect.fy + (dayGeom.yNew1 - weekTargetRect.fy) * zoomT;
  const fh = weekTargetRect.fh + (dayGeom.newH - weekTargetRect.fh) * zoomT;
  const fy2 = fy + fh;

  let clipDefs = `<clipPath id="wd-chart-clip"><rect x="${chartLeft.toFixed(1)}" y="${(hdrY - 8).toFixed(1)}" width="${(W - rightPad - chartLeft).toFixed(1)}" height="${(H - hdrY + 6).toFixed(1)}"/></clipPath>`;
  const hatchOpacity = zoom.daySideConflict ? clamp01((zoomT - 0.35) / 0.65) : 0;
  const newCardOverlaps: Array<{ top: number; bot: number }> = [];

  // Week-side ghost layout for non-focus days AND week-side start rects for focus-day events.
  const weekGhosts = layoutWeekTimedGhosts({
    existingEvents: input.existingEvents,
    days,
    winStart: weekWinStart,
    winSpan: weekWinSpan,
    gridTop: 100,
    usableH,
    yAt: (hr) => 100 + (hr - weekWinStart) * weekRowH,
    colX: (idx) => weekLeft + idx * weekColW,
    colW: weekColW,
  });
  const focusWeekRectByKey = new Map<string, WeekTimedGhostItem>();
  for (const item of weekGhosts.items) {
    if (item.dayIdx === focusCol) {
      focusWeekRectByKey.set(item.key, item);
    }
  }

  let ghosts = "";
  // Sibling day columns fade out smoothly using packed Week ghost rects.
  if (siblingOpacity > 0.01) {
    for (const item of weekGhosts.items) {
      if (item.dayIdx === focusCol) continue;
      const relX = (item.x - (weekLeft + item.dayIdx * weekColW)) / weekColW;
      const relW = item.w / weekColW;
      const gx = colX(item.dayIdx) + relX * focusW;
      const gw = Math.max(4, relW * focusW);
      const gy = gridTop + (item.y1 - 100);
      if (gx + gw < chartLeft - 4 || gx > W + 4) continue;
      ghosts += `<g opacity="${siblingOpacity.toFixed(3)}">`;
      ghosts += `<rect x="${gx.toFixed(1)}" y="${gy.toFixed(1)}" width="${gw.toFixed(1)}" height="${item.h.toFixed(1)}" rx="5" fill="${p.ghostBg}" stroke="${p.ghostBorder}"/>`;
      if (item.h >= 16 && gw >= 24) {
        ghosts += `<text x="${(gx + 4).toFixed(1)}" y="${(gy + 11.5).toFixed(1)}" fill="${p.ghostText}" font-size="8.4">${escapeXml(truncateVisual(item.ev.title, Math.max(3, Math.floor((gw - 8) / 5.4))))}</text>`;
      }
      ghosts += `</g>`;
    }
  }

  // Focus day events interpolate smoothly from their exact Week ghost rect to their exact Day Scene rect!
  let focusGhostIdx = 0;
  for (const item of dayGeom.dayExisting) {
    if (item.opacity <= 0.01 || item.w < 2) continue;
    const wk = focusWeekRectByKey.get(item.key);
    const startX = wk ? wk.x : weekLeft + focusCol * weekColW + 4;
    const startW = wk ? wk.w : Math.max(8, weekColW - 8);
    const startY1 = wk ? wk.y1 : item.y1 + 30;
    const startH = wk ? wk.h : item.h;

    const gx = startX + (item.x - startX) * zoomT;
    const gw = Math.max(4, startW + (item.w - startW) * zoomT);
    const y1 = startY1 + (item.y1 - startY1) * zoomT;
    const h = Math.max(3, startH + (item.h - startH) * zoomT);
    const rxVal = (5 + (dayCardRadius(item.h) - 5) * zoomT).toFixed(1);

    let hatchRect = "";
    if (item.isSplit && hatchOpacity > 0.01) {
      const ovTop = Math.max(y1, fy);
      const ovBot = Math.min(y1 + h, fy2);
      if (ovBot > ovTop + 1) {
        const cid = `wd-clip-ex-${focusGhostIdx++}`;
        clipDefs += `<clipPath id="${cid}"><rect x="${gx.toFixed(1)}" y="${y1.toFixed(1)}" width="${gw.toFixed(1)}" height="${h.toFixed(1)}" rx="${rxVal}"/></clipPath>`;
        hatchRect = `<rect x="${gx.toFixed(1)}" y="${ovTop.toFixed(1)}" width="${gw.toFixed(1)}" height="${(ovBot - ovTop).toFixed(1)}" fill="url(#cf-hatch)" fill-opacity="${hatchOpacity.toFixed(2)}" clip-path="url(#${cid})"/>`;
        newCardOverlaps.push({ top: ovTop, bot: ovBot });
      }
    }

    ghosts += `<g opacity="${item.opacity.toFixed(3)}">`;
    ghosts += `<rect x="${gx.toFixed(1)}" y="${y1.toFixed(1)}" width="${gw.toFixed(1)}" height="${h.toFixed(1)}" rx="${rxVal}" fill="${p.ghostBg}"/>`;
    ghosts += hatchRect;
    ghosts += `<rect x="${gx.toFixed(1)}" y="${y1.toFixed(1)}" width="${gw.toFixed(1)}" height="${h.toFixed(1)}" rx="${rxVal}" fill="none" stroke="${p.ghostBorder}" stroke-width="${(1 + 0.2 * zoomT).toFixed(1)}"/>`;

    const exDayLblOp = clamp01((gw - 115) / 45);
    const exWeekLblOp = clamp01((130 - gw) / 35);
    if (exDayLblOp > 0.01) {
      ghosts += `<g opacity="${exDayLblOp.toFixed(3)}">${renderDayCardLabel({
        x: gx,
        y1,
        w: gw,
        h,
        title: item.ev.title,
        timeText: item.timeLabel,
        twoLineSub: item.isSplit ? `Existing · ${item.timeLabel}` : item.timeLabel,
        dotColor: p.text3,
        titleColor: p.text2,
        subColor: p.text3,
        titleWeight: 600,
      })}</g>`;
    }
    if (exWeekLblOp > 0.01 && h >= 16 && gw >= 24) {
      ghosts += `<text x="${(gx + 4).toFixed(1)}" y="${(y1 + 11.5).toFixed(1)}" fill="${p.ghostText}" fill-opacity="${exWeekLblOp.toFixed(3)}" font-size="8.4">${escapeXml(truncateVisual(item.ev.title, Math.max(3, Math.floor((gw - 8) / 5.4))))}</text>`;
    }
    ghosts += `</g>`;
  }

  const cardRx = (6 + (dayCardRadius(dayGeom.newH) - 6) * zoomT).toFixed(1);
  let newHatchRects = "";
  if (newCardOverlaps.length > 0 && hatchOpacity > 0.01) {
    clipDefs += `<clipPath id="wd-clip-new"><rect x="${cardX.toFixed(1)}" y="${fy.toFixed(1)}" width="${cardW.toFixed(1)}" height="${fh.toFixed(1)}" rx="${cardRx}"/></clipPath>`;
    newHatchRects = newCardOverlaps
      .map(
        (ov) =>
          `<rect x="${cardX.toFixed(1)}" y="${ov.top.toFixed(1)}" width="${cardW.toFixed(1)}" height="${(ov.bot - ov.top).toFixed(1)}" fill="url(#cf-hatch)" fill-opacity="${hatchOpacity.toFixed(2)}" clip-path="url(#wd-clip-new)"/>`,
      )
      .join("");
  }

  const cardFillT = clamp01(zoomT * 1.45);
  const cardFill = lerpColor(p.blue, dayAccentSoft, cardFillT);
  const cardStroke = lerpColor(p.blue, dayAccentBorder, cardFillT);
  const newTime = `${formatCompactTime(input.startDate)}–${formatCompactTime(input.endDate)}`;
  const durLabel = formatDurationLabel(input.startDate, input.endDate, false);
  const newTimeCompact = cardW >= 360 ? `${newTime} · ${durLabel}` : newTime;
  const newTwoLineSub = zoom.daySideConflict ? `${newTime} · New` : `${newTime} · ${durLabel}`;

  let targetEv = `
    <rect x="${cardX.toFixed(1)}" y="${fy.toFixed(1)}" width="${cardW.toFixed(1)}" height="${fh.toFixed(1)}" rx="${cardRx}" fill="${cardFill}"/>
    ${newHatchRects}
    <rect x="${cardX.toFixed(1)}" y="${fy.toFixed(1)}" width="${cardW.toFixed(1)}" height="${fh.toFixed(1)}" rx="${cardRx}" fill="none" stroke="${cardStroke}" stroke-width="${(0.5 + 1.0 * zoomT).toFixed(1)}"/>
  `;
  const weekCardLblOp = clamp01((0.52 - zoomT) / 0.22);
  const dayCardLblOp = cardW >= 130 ? clamp01((zoomT - 0.45) / 0.22) : 0;
  if (weekCardLblOp > 0.01) {
    targetEv += `
      <g opacity="${weekCardLblOp.toFixed(3)}">
        <text x="${(cardX + 6).toFixed(1)}" y="${(fy + 12.5).toFixed(1)}" fill="#ffffff" font-size="9.2" font-weight="700">${escapeXml(truncateVisual(input.title, Math.max(6, Math.floor(cardW / 8))))}</text>
        ${fh >= 23 ? `<text x="${(cardX + 6).toFixed(1)}" y="${(fy + 22.5).toFixed(1)}" fill="rgba(255,255,255,0.9)" font-size="8.1">${formatCompactTime(input.startDate)}</text>` : ""}
      </g>
    `;
  }
  if (dayCardLblOp > 0.01) {
    targetEv += `<g opacity="${dayCardLblOp.toFixed(3)}">${renderDayCardLabel({
      x: cardX,
      y1: fy,
      w: cardW,
      h: fh,
      title: input.title,
      timeText: newTimeCompact,
      twoLineSub: newTwoLineSub,
      dotColor: dayAccent,
      titleColor: p.text,
      subColor: dayAccent,
      titleWeight: 650,
      timeWeight: 600,
    })}</g>`;
  }

  let dayChrome = "";
  if (dayChromeOpacity > 0.01) {
    const nowHr = getElapsedHoursOnDay(now, startOfLocalDay(focusDate));
    let nowLine = "";
    if (zoom.focusDayKey === todayKey && nowHr >= winStart && nowHr <= winStart + winSpan) {
      const yNow = yAtHr(nowHr);
      const nowLbl = `NOW ${formatCompactTime(now)}`;
      nowLine = `
        <line x1="56" y1="${yNow.toFixed(1)}" x2="${W - 4}" y2="${yNow.toFixed(1)}" stroke="${p.coral}" stroke-width="1.5"/>
        <circle cx="56" cy="${yNow.toFixed(1)}" r="3.5" fill="${p.coral}"/>
        <rect x="${W - 76}" y="${(yNow - 9).toFixed(1)}" width="72" height="18" rx="9" fill="${p.coral}"/>
        <text x="${W - 40}" y="${(yNow + 3.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700">${escapeXml(nowLbl)}</text>
      `;
    }
    const scheduleStatus = input.scheduleStatus ?? "ready";
    const footer = buildDayFooter(
      scheduleStatus,
      zoom.daySideConflict,
      conflicts.nextFreeStart,
      dayEventCount,
      p,
      dayAccent,
      W,
      H,
    );
    dayChrome = `<g opacity="${dayChromeOpacity.toFixed(3)}">${nowLine}${footer}</g>`;
  }

  const defs = `<defs><pattern id="cf-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="${p.amber}" stroke-width="2" stroke-opacity="0.22"/></pattern>${clipDefs}</defs>`;
  const clippedChart = `<g clip-path="url(#wd-chart-clip)">${cols}${ghosts}${targetEv}</g>`;

  return svgWrap(W, H, p, defs + top + hours + clippedChart + dayChrome);
}

function renderWeekAllDaySvg(input: VizInput, p: Palette, now: Date): string {
  const W = 560;
  const H = 326;
  const badge = formatRelativeBadge(input.startDate, input.endDate, true, now);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, true, input.calendarTitle),
    badge,
    p.coral,
    p.coralSoft,
    p.coralBorder,
  );

  const todayKey = formatLocalDateOnly(now);
  const targetKey = formatLocalDateOnly(input.startDate);
  const origin = computeRollingWeekOrigin(input.startDate, now);

  const pad = 4;
  const gap = 8;
  const cardW = (W - pad * 2 - gap * 6) / 7;
  const cardY = 74;
  const cardH = 198;

  const targetCol = Math.max(0, Math.min(6, diffCalendarDays(origin, parseDateInput(targetKey, true))));
  const ws = input.weekSlide ?? null;
  const slideT = ws ? clamp01(ws.slideT) : 1;
  const fromDate = ws ? parseDateInput(ws.fromDayKey, true) : input.startDate;
  const fromOrigin = ws ? computeRollingWeekOrigin(fromDate, now) : origin;
  const originShiftCols = diffCalendarDays(fromOrigin, origin);
  const fromCol = ws
    ? originShiftCols !== 0
      ? Math.max(0, Math.min(6, diffCalendarDays(fromOrigin, fromDate)))
      : Math.max(0, Math.min(6, diffCalendarDays(origin, fromDate)))
    : targetCol;
  const activeColFloat = ws ? fromCol + (targetCol - fromCol) * slideT : targetCol;
  const isSliding = Boolean(ws && slideT < 0.999);
  const gridShiftX = isSliding && originShiftCols !== 0 ? originShiftCols * (cardW + gap) * (1 - slideT) : 0;

  let cards = "";
  let targetDayEvents = 0;
  const scheduleStatus = input.scheduleStatus ?? "ready";
  for (let i = 0; i < 7; i++) {
    const d = addDays(origin, i);
    const key = formatLocalDateOnly(d);
    const isToday = key === todayKey;
    const isTarget = key === targetKey;
    const isActiveCol = !isSliding ? isTarget : Math.abs(i - activeColFloat) < 0.45;
    const actualBusy = countEventsOnDay(key, input.existingEvents);
    const dotCount = Math.min(4, actualBusy);
    if (isTarget) targetDayEvents = actualBusy;

    const x = pad + i * (cardW + gap);
    const bg = !isSliding && isTarget ? p.coralSoft : isToday ? p.surface2 : p.surface;
    const brd = !isSliding && isTarget ? p.coralBorder : isToday ? p.todayRing : p.border;
    const bw = !isSliding && isTarget ? 1.6 : 1;

    cards += `
      <rect x="${x.toFixed(1)}" y="${cardY}" width="${cardW.toFixed(1)}" height="${cardH}" rx="12" fill="${bg}" stroke="${brd}" stroke-width="${bw}"/>
      <text x="${(x + cardW / 2).toFixed(1)}" y="${cardY + 30}" text-anchor="middle" fill="${isActiveCol ? p.coral : p.text3}" font-size="10" font-weight="650">${DOW_UPPER[d.getDay()]}</text>
      <text x="${(x + cardW / 2).toFixed(1)}" y="${cardY + 72}" text-anchor="middle" fill="${isActiveCol ? p.text : p.text2}" font-size="24" font-weight="700">${d.getDate()}</text>
    `;

    if (!isSliding && isTarget) {
      cards += `
        <rect x="${(x + 7).toFixed(1)}" y="${cardY + 94}" width="${(cardW - 14).toFixed(1)}" height="20" rx="10" fill="${p.coral}"/>
        <text x="${(x + cardW / 2).toFixed(1)}" y="${cardY + 107}" text-anchor="middle" fill="#ffffff" font-size="8.8" font-weight="700">ALL DAY</text>
      `;
    } else if (isToday) {
      cards += `<text x="${(x + cardW / 2).toFixed(1)}" y="${cardY + 104}" text-anchor="middle" fill="${p.coral}" font-size="9" font-weight="650">TODAY</text>`;
    }

    if (dotCount > 0) {
      const span = (dotCount - 1) * 7;
      for (let b = 0; b < dotCount; b++) {
        const dx = x + cardW / 2 - span / 2 + b * 7;
        cards += `<circle cx="${dx.toFixed(1)}" cy="${cardY + 148}" r="2.4" fill="${isActiveCol ? p.coral : p.text3}" fill-opacity="0.78"/>`;
      }
      if (actualBusy > 4) {
        cards += `<text x="${(x + cardW / 2).toFixed(1)}" y="${cardY + 163}" text-anchor="middle" fill="${isActiveCol ? p.coral : p.text3}" font-size="8" font-weight="650">+${actualBusy - 4}</text>`;
      }
    } else if (!isSliding && isTarget && scheduleStatus === "ready") {
      cards += `<text x="${(x + cardW / 2).toFixed(1)}" y="${cardY + 150}" text-anchor="middle" fill="${p.coral}" font-size="8.8" font-weight="550">Open day</text>`;
    }
  }

  let slideOverlay = "";
  if (isSliding) {
    const sx = pad + activeColFloat * (cardW + gap);
    slideOverlay = `
      <rect x="${sx.toFixed(1)}" y="${cardY}" width="${cardW.toFixed(1)}" height="${cardH}" rx="12" fill="${p.coralSoft}" stroke="${p.coralBorder}" stroke-width="1.6"/>
      <rect x="${(sx + 7).toFixed(1)}" y="${cardY + 94}" width="${(cardW - 14).toFixed(1)}" height="20" rx="10" fill="${p.coral}"/>
      <text x="${(sx + cardW / 2).toFixed(1)}" y="${cardY + 107}" text-anchor="middle" fill="#ffffff" font-size="8.8" font-weight="700">ALL DAY</text>
    `;
  }

  const endWindow = addDays(origin, 6);
  const footMsg =
    scheduleStatus === "loading"
      ? "Checking schedule… · ⌥←/→ ±1d · ⌥↑/↓ ±1wk · ↵ Save"
      : scheduleStatus === "error"
        ? "Schedule unavailable · ⌥←/→ ±1d · ⌥↑/↓ ±1wk · ↵ Save"
        : scheduleStatus === "partial"
          ? "Schedule partially loaded · ⌥←/→ ±1d · ⌥↑/↓ ±1wk · ↵ Save"
          : targetDayEvents > 0
            ? `${targetDayEvents} other ${targetDayEvents === 1 ? "event" : "events"} on ${DOW_SHORT[input.startDate.getDay()]} · ⌥←/→ ±1d · ⌥↑/↓ ±1wk`
            : `All-day banner · Window ${MONTH_SHORT[origin.getMonth()]} ${origin.getDate()} – ${MONTH_SHORT[endWindow.getMonth()]} ${endWindow.getDate()}`;
  const footDot =
    scheduleStatus === "error" || scheduleStatus === "partial"
      ? p.amber
      : scheduleStatus === "loading"
        ? p.text3
        : p.coral;
  const footerBar = `
    <rect x="4" y="${H - 32}" width="${W - 8}" height="26" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="${H - 19}" r="3.5" fill="${footDot}"/>
    <text x="29" y="${H - 15}" fill="${p.text2}" font-size="10.8">${escapeXml(footMsg)}</text>
  `;

  const defs = `<defs><clipPath id="wk-ad-clip"><rect x="0" y="${cardY - 4}" width="${W}" height="${cardH + 8}"/></clipPath></defs>`;
  const body =
    Math.abs(gridShiftX) > 0.2
      ? `<g clip-path="url(#wk-ad-clip)"><g transform="translate(${gridShiftX.toFixed(1)}, 0)">${cards}</g>${slideOverlay}</g>`
      : `${cards}${slideOverlay}`;

  return svgWrap(W, H, p, defs + top + body + footerBar);
}

function getMonthGridGeometry(year: number, month: number, variant: "month" | "far") {
  const cells = getMonthCells(year, month);
  const rows = cells.length / 7;
  const calX = 4;
  const calY = variant === "far" ? 108 : 64;
  const calW = variant === "far" ? 328 : 342;
  const headerOffset = variant === "far" ? 36 : 42;
  const cellW = calW / 7;
  const cellH = variant === "far" ? (rows > 5 ? 23 : 27) : rows > 5 ? 29 : 34;
  const cellCenter = (idx: number) => {
    const col = idx % 7;
    const row = Math.floor(idx / 7);
    return {
      col,
      row,
      cx: calX + col * cellW + cellW / 2,
      cy: calY + headerOffset + row * cellH + cellH / 2,
    };
  };
  return { cells, rows, calX, calY, calW, headerOffset, cellW, cellH, cellCenter };
}

function formatMonthDistanceText(deltaDays: number): string {
  if (deltaDays === 0) return "Today";
  if (deltaDays === 1) return "Tomorrow";
  if (deltaDays === -1) return "Yesterday";
  if (deltaDays > 1 && deltaDays < 7) return `In ${deltaDays} days`;
  if (deltaDays >= 7) {
    const weeksAway = Math.max(1, Math.round(deltaDays / 7));
    return `${weeksAway} ${weeksAway === 1 ? "week" : "weeks"} from today`;
  }
  return `${Math.abs(deltaDays)} days ago`;
}

function renderHorizonStripSvg(params: {
  now: Date;
  targetYear: number;
  targetMonth: number;
  accent: string;
  accentSoft: string;
  p: Palette;
  W: number;
  sy?: number;
}): string {
  const { now, targetYear, targetMonth, accent, accentSoft, p, W, sy = 62 } = params;
  const sx = 4;
  const sw = W - 8;
  const gap = 4;
  const mw = (sw - gap * 11) / 12;

  const targetYm = targetYear * 12 + targetMonth;
  const nowYm = now.getFullYear() * 12 + now.getMonth();

  type Slot =
    | {
        kind: "month";
        year: number;
        month: number;
        isNow: boolean;
        isTarget: boolean;
        isBetween: boolean;
        showYr: boolean;
      }
    | { kind: "jump"; label: string };

  const slots: Slot[] = [];
  if (targetYm >= nowYm && targetYm < nowYm + 12) {
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const ym = d.getFullYear() * 12 + d.getMonth();
      const isNow = i === 0;
      const isTarget = ym === targetYm;
      slots.push({
        kind: "month",
        year: d.getFullYear(),
        month: d.getMonth(),
        isNow,
        isTarget,
        isBetween: ym > nowYm && ym < targetYm,
        showYr: i === 0 || d.getMonth() === 0 || isTarget,
      });
    }
  } else if (targetYm >= nowYm + 12) {
    for (let i = 0; i < 10; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const ym = d.getFullYear() * 12 + d.getMonth();
      slots.push({
        kind: "month",
        year: d.getFullYear(),
        month: d.getMonth(),
        isNow: i === 0,
        isTarget: false,
        isBetween: ym > nowYm,
        showYr: i === 0 || d.getMonth() === 0,
      });
    }
    slots.push({ kind: "jump", label: `+${targetYm - nowYm}m` });
    slots.push({
      kind: "month",
      year: targetYear,
      month: targetMonth,
      isNow: false,
      isTarget: true,
      isBetween: false,
      showYr: true,
    });
  } else {
    slots.push({
      kind: "month",
      year: targetYear,
      month: targetMonth,
      isNow: false,
      isTarget: true,
      isBetween: false,
      showYr: true,
    });
    slots.push({ kind: "jump", label: `${targetYm - nowYm}m` });
    for (let i = 0; i < 10; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      slots.push({
        kind: "month",
        year: d.getFullYear(),
        month: d.getMonth(),
        isNow: i === 0,
        isTarget: false,
        isBetween: false,
        showYr: i === 0 || d.getMonth() === 0,
      });
    }
  }

  let strip = "";
  slots.forEach((slot, i) => {
    const x = sx + i * (mw + gap);
    if (slot.kind === "jump") {
      strip += `
        <rect x="${x.toFixed(1)}" y="${sy.toFixed(1)}" width="${mw.toFixed(1)}" height="32" rx="7" fill="${accentSoft}" fill-opacity="0.35" stroke="${p.border}" stroke-dasharray="2 2"/>
        <text x="${(x + mw / 2).toFixed(1)}" y="${(sy + 15).toFixed(1)}" text-anchor="middle" fill="${p.text2}" font-size="10.5" font-weight="700">…</text>
        <text x="${(x + mw / 2).toFixed(1)}" y="${(sy + 26).toFixed(1)}" text-anchor="middle" fill="${p.text3}" font-size="7.5">${escapeXml(slot.label)}</text>
      `;
      return;
    }
    const fill = slot.isTarget ? accent : slot.isNow ? p.todayBg : slot.isBetween ? accentSoft : p.surface;
    const brd = slot.isTarget ? accent : slot.isNow ? p.todayRing : p.border;
    const tc = slot.isTarget ? "#ffffff" : slot.isNow ? p.coral : p.text2;
    strip += `
      <rect x="${x.toFixed(1)}" y="${sy.toFixed(1)}" width="${mw.toFixed(1)}" height="32" rx="7" fill="${fill}" fill-opacity="${slot.isBetween ? 0.45 : 1}" stroke="${brd}"/>
      <text x="${(x + mw / 2).toFixed(1)}" y="${(sy + 15).toFixed(1)}" text-anchor="middle" fill="${tc}" font-size="9.5" font-weight="650">${MONTH_SHORT[slot.month]}</text>
      <text x="${(x + mw / 2).toFixed(1)}" y="${(sy + 26).toFixed(1)}" text-anchor="middle" fill="${slot.isTarget ? "rgba(255,255,255,0.85)" : p.text3}" font-size="8">${slot.showYr ? `'${String(slot.year).slice(2)}` : ""}</text>
    `;
  });

  return strip;
}

function renderMonthSummaryPanelSvg(params: {
  rx: number;
  calY: number;
  rw: number;
  targetDate: Date;
  now: Date;
  input: VizInput;
  accent: string;
  hasConflict: boolean;
  conflicts: ConflictAnalysis;
  dayEventCount: number;
  p: Palette;
}): string {
  const { rx, calY, rw, targetDate, now, input, accent, hasConflict, conflicts, dayEventCount, p } = params;
  const month = targetDate.getMonth();
  const targetDay = targetDate.getDate();
  const deltaDays = diffCalendarDays(now, targetDate);
  const distText = formatMonthDistanceText(deltaDays);
  const timeText = input.isAllDay
    ? "All-day event"
    : `${formatShortTime(input.startDate)} – ${formatShortTime(input.endDate)}`;
  const primaryConflict = conflicts.overlappingTimed[0];
  const scheduleStatus = input.scheduleStatus ?? "ready";
  const loadLine =
    hasConflict && primaryConflict
      ? `
    <circle cx="${rx + 18}" cy="${calY + 188}" r="3.2" fill="${p.amber}"/>
    <text x="${rx + 26}" y="${calY + 192}" fill="${p.amber}" font-size="10.5" font-weight="600">${escapeXml(
      conflicts.overlappingTimed.length === 1
        ? `Overlaps ${truncateVisual(primaryConflict.event.title, 15)}`
        : `${conflicts.overlappingTimed.length} overlapping events`,
    )}</text>`
      : scheduleStatus === "loading"
        ? `<text x="${rx + 14}" y="${calY + 192}" fill="${p.text3}" font-size="10.5">Checking schedule…</text>`
        : scheduleStatus === "error"
          ? `<text x="${rx + 14}" y="${calY + 192}" fill="${p.amber}" font-size="10.5">Schedule unavailable</text>`
          : scheduleStatus === "partial"
            ? `<text x="${rx + 14}" y="${calY + 192}" fill="${p.amber}" font-size="10.5">Schedule partially loaded</text>`
            : `<text x="${rx + 14}" y="${calY + 192}" fill="${p.text2}" font-size="10.5">${escapeXml(
                dayEventCount > 0
                  ? `${dayEventCount} other ${dayEventCount === 1 ? "event" : "events"} that day`
                  : `Calendar: ${truncateVisual(input.calendarTitle || "Default", 16)}`,
              )}</text>`;

  return `
    <rect x="${rx}" y="${calY + 4}" width="${rw}" height="212" rx="12" fill="${p.surface}" stroke="${p.border}"/>
    <text x="${rx + 14}" y="${calY + 28}" fill="${p.text3}" font-size="10" font-weight="600" letter-spacing="0.5">TARGET DATE</text>
    <text x="${rx + 14}" y="${calY + 52}" fill="${p.text}" font-size="17.5" font-weight="700">${DOW_SHORT[targetDate.getDay()]}, ${MONTH_SHORT[month]} ${targetDay}</text>
    <text x="${rx + 14}" y="${calY + 70}" fill="${accent}" font-size="11.5" font-weight="600">${escapeXml(timeText)}</text>
    <line x1="${rx + 14}" y1="${calY + 88}" x2="${rx + rw - 14}" y2="${calY + 88}" stroke="${p.gridLine}"/>
    <text x="${rx + 14}" y="${calY + 110}" fill="${p.text3}" font-size="10" font-weight="600" letter-spacing="0.5">DISTANCE</text>
    <text x="${rx + 14}" y="${calY + 128}" fill="${p.text2}" font-size="11.5">${escapeXml(distText)}</text>
    <line x1="${rx + 14}" y1="${calY + 144}" x2="${rx + rw - 14}" y2="${calY + 144}" stroke="${p.gridLine}" stroke-width="2"/>
    <circle cx="${rx + 16}" cy="${calY + 144}" r="3.5" fill="${p.coral}"/>
    <circle cx="${rx + rw - 16}" cy="${calY + 144}" r="4.5" fill="${accent}"/>
    <text x="${rx + 14}" y="${calY + 160}" fill="${p.text3}" font-size="9.5">${MONTH_SHORT[now.getMonth()]} ${now.getDate()}</text>
    <text x="${rx + rw - 14}" y="${calY + 160}" text-anchor="end" fill="${accent}" font-size="9.5" font-weight="600">${MONTH_SHORT[month]} ${targetDay}</text>
    ${loadLine}
  `;
}

function renderFarSummaryPanelSvg(params: {
  rx: number;
  calY: number;
  rw: number;
  targetDate: Date;
  now: Date;
  input: VizInput;
  accent: string;
  hasConflict: boolean;
  conflicts: ConflictAnalysis;
  p: Palette;
}): string {
  const { rx, calY, rw, targetDate, now, input, accent, hasConflict, conflicts, p } = params;
  const year = targetDate.getFullYear();
  const month = targetDate.getMonth();
  const targetDay = targetDate.getDate();
  const deltaDays = diffCalendarDays(now, targetDate);
  const yrHeader = year !== now.getFullYear() ? "YEAR CHECK" : "FAR HORIZON";
  const timeLine = input.isAllDay
    ? "All-day event"
    : `${formatShortTime(input.startDate)} – ${formatShortTime(input.endDate)}`;
  const primaryConflict = conflicts.overlappingTimed[0];
  const scheduleStatus = input.scheduleStatus ?? "ready";
  const footerMeta =
    hasConflict && primaryConflict
      ? `
    <text x="${rx + 14}" y="${calY + 136}" fill="${p.amber}" font-size="9.5" font-weight="650" letter-spacing="0.4">CONFLICT</text>
    <text x="${rx + 14}" y="${calY + 152}" fill="${p.amber}" font-size="10.5" font-weight="600">${escapeXml(
      conflicts.overlappingTimed.length === 1
        ? `Overlaps ${truncateVisual(primaryConflict.event.title, 15)}`
        : `${conflicts.overlappingTimed.length} overlapping events`,
    )}</text>`
      : scheduleStatus === "error" || scheduleStatus === "partial"
        ? `
    <text x="${rx + 14}" y="${calY + 136}" fill="${p.amber}" font-size="9.5" font-weight="650" letter-spacing="0.4">SCHEDULE</text>
    <text x="${rx + 14}" y="${calY + 152}" fill="${p.amber}" font-size="10.5">${scheduleStatus === "error" ? "Unavailable" : "Partially loaded"}</text>`
        : `
    <text x="${rx + 14}" y="${calY + 136}" fill="${p.text3}" font-size="10.5">Time:</text>
    <text x="${rx + 14}" y="${calY + 152}" fill="${p.text2}" font-size="10.5" font-weight="550">${escapeXml(timeLine)}</text>`;

  return `
    <rect x="${rx}" y="${calY + 2}" width="${rw}" height="170" rx="12" fill="${p.surface}" stroke="${p.border}"/>
    <text x="${rx + 14}" y="${calY + 24}" fill="${p.text3}" font-size="9.5" font-weight="650" letter-spacing="0.5">${yrHeader}</text>
    <text x="${rx + 14}" y="${calY + 54}" fill="${accent}" font-size="26" font-weight="750" letter-spacing="-0.8">${year}</text>
    <text x="${rx + 14}" y="${calY + 76}" fill="${p.text}" font-size="12" font-weight="600">${DOW_SHORT[targetDate.getDay()]}, ${MONTH_SHORT[month]} ${targetDay}</text>
    <text x="${rx + 14}" y="${calY + 95}" fill="${p.text2}" font-size="11">${deltaDays >= 0 ? `${deltaDays} days from today` : `${Math.abs(deltaDays)} days ago`}</text>
    <line x1="${rx + 14}" y1="${calY + 114}" x2="${rx + rw - 14}" y2="${calY + 114}" stroke="${p.gridLine}"/>
    ${footerMeta}
  `;
}

function renderMonthSvg(
  input: VizInput,
  p: Palette,
  now: Date,
  dayEventCount: number,
  conflicts: ConflictAnalysis,
): string {
  const W = 560;
  const H = 326;
  const hasConflict = !input.isAllDay && conflicts.overlappingTimed.length > 0;
  const accent = hasConflict ? p.amber : p.indigo;
  const accentSoft = hasConflict ? p.amberSoft : p.indigoSoft;
  const accentBorder = hasConflict ? p.amberBorder : p.indigoBorder;
  const badge = hasConflict
    ? conflicts.overlappingTimed.length === 1
      ? `${conflicts.overlappingTimed[0].overlapMinutes}m Overlap`
      : `${conflicts.overlappingTimed.length} Overlaps`
    : formatRelativeBadge(input.startDate, input.endDate, input.isAllDay, now);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  const year = input.startDate.getFullYear();
  const month = input.startDate.getMonth();
  const targetDay = input.startDate.getDate();
  const targetKey = formatLocalDateOnly(input.startDate);
  const todayKey = formatLocalDateOnly(now);

  const geom = getMonthGridGeometry(year, month, "month");
  const { cells, calX, calY, cellW, cellCenter } = geom;

  const ms = input.monthSlide ?? null;
  const sameMonthSlide = Boolean(ms && ms.crossMonthDir === 0 && ms.slideT < 0.999);
  const toIdx = cells.findIndex((c) => c.dateKey === targetKey);
  const fromIdx = sameMonthSlide ? cells.findIndex((c) => c.dateKey === ms!.fromDayKey) : -1;
  const hasPillSlide = sameMonthSlide && toIdx >= 0 && fromIdx >= 0 && toIdx !== fromIdx;

  let grid = `<text x="${calX}" y="${calY + 14}" fill="${p.text}" font-size="13" font-weight="650">${MONTH_NAMES[month]} ${year}</text>`;
  ["S", "M", "T", "W", "T", "F", "S"].forEach((d, i) => {
    grid += `<text x="${calX + i * cellW + cellW / 2}" y="${calY + 34}" text-anchor="middle" fill="${p.text3}" font-size="10" font-weight="600">${d}</text>`;
  });

  cells.forEach((c, idx) => {
    const { cx, cy } = cellCenter(idx);
    const isTarget = c.inMonth && c.day === targetDay;
    const isToday = c.dateKey === todayKey;

    if (isTarget && !hasPillSlide) {
      grid += `<rect x="${(cx - 15).toFixed(1)}" y="${(cy - 11).toFixed(1)}" width="30" height="22" rx="7" fill="${accent}"/>`;
      grid += `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700">${c.day}</text>`;
    } else {
      if (isToday) {
        grid += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10" fill="${p.todayBg}" stroke="${p.todayRing}" stroke-width="1"/>`;
      }
      grid += `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="${isToday ? p.coral : c.inMonth ? p.text2 : p.text3}" fill-opacity="${c.inMonth ? 1 : 0.3}" font-size="11.5" font-weight="${isToday ? 700 : 500}">${c.day}</text>`;
      if (c.inMonth && countEventsOnDay(c.dateKey, input.existingEvents) > 0) {
        grid += `<circle cx="${cx.toFixed(1)}" cy="${(cy + 10).toFixed(1)}" r="1.7" fill="${p.text3}" fill-opacity="0.7"/>`;
      }
    }
  });

  if (hasPillSlide) {
    const fromC = cellCenter(fromIdx);
    const toC = cellCenter(toIdx);
    const t = clamp01(ms!.slideT);
    const px = fromC.cx + (toC.cx - fromC.cx) * t;
    const py = fromC.cy + (toC.cy - fromC.cy) * t;
    grid += `<rect x="${(px - 15).toFixed(1)}" y="${(py - 11).toFixed(1)}" width="30" height="22" rx="7" fill="${accent}"/>`;
    grid += `<text x="${px.toFixed(1)}" y="${(py + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700">${t < 0.45 ? cells[fromIdx].day : targetDay}</text>`;
  }

  if (ms && ms.crossMonthDir !== 0 && ms.slideT < 0.999) {
    const dx = ms.crossMonthDir * 28 * (1 - clamp01(ms.slideT));
    const op = 0.35 + 0.65 * clamp01(ms.slideT);
    grid = `<g transform="translate(${dx.toFixed(1)}, 0)" opacity="${op.toFixed(3)}">${grid}</g>`;
  }

  const rx = 362;
  const rw = W - rx - 4;
  const rightPanel = renderMonthSummaryPanelSvg({
    rx,
    calY,
    rw,
    targetDate: input.startDate,
    now,
    input,
    accent,
    hasConflict,
    conflicts,
    dayEventCount,
    p,
  });

  const scheduleStatus = input.scheduleStatus ?? "ready";
  const footer = buildMonthFooter(
    input.isAllDay,
    scheduleStatus,
    hasConflict,
    conflicts.nextFreeStart,
    p,
    accent,
    W,
    H,
  );

  return svgWrap(W, H, p, top + grid + rightPanel + footer);
}

function renderMultiDaySvg(input: VizInput, p: Palette, conflicts: ConflictAnalysis): string {
  const W = 560;
  const H = 298;
  const occEnd = getDraftOccupiedEndDay(input.startDate, input.endDate, input.isAllDay);
  const spanDays = Math.max(2, diffCalendarDays(input.startDate, occEnd) + 1);
  const hasTimedConflict = !input.isAllDay && conflicts.overlappingTimed.length > 0;
  const primary = conflicts.overlappingTimed[0];
  const accent = hasTimedConflict ? p.amber : p.purple;
  const accentSoft = hasTimedConflict ? p.amberSoft : p.purpleSoft;
  const accentBorder = hasTimedConflict ? p.amberBorder : p.purpleBorder;
  const badge = hasTimedConflict
    ? conflicts.overlappingTimed.length === 1
      ? `${primary.overlapMinutes}m Overlap`
      : `${conflicts.overlappingTimed.length} Overlaps`
    : `${spanDays} days`;

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  const year = input.startDate.getFullYear();
  const month = input.startDate.getMonth();
  const startDay = input.startDate.getDate();
  const endDay = occEnd.getDate();

  const calX = 4;
  const calY = 66;
  const calW = W - 8;
  const cells = getMonthCells(year, month);
  const rows = cells.length / 7;
  const cellW = calW / 7;
  const cellH = rows > 5 ? 27 : 32;

  let grid = `<text x="${calX}" y="${calY + 14}" fill="${p.text}" font-size="13" font-weight="650">${MONTH_NAMES[month]} ${year}</text>`;
  grid += `<text x="${W - 4}" y="${calY + 14}" text-anchor="end" fill="${accent}" font-size="11.5" font-weight="600">${MONTH_SHORT[month]} ${startDay} → ${MONTH_SHORT[month]} ${endDay}</text>`;

  DOW_UPPER.forEach((d, i) => {
    grid += `<text x="${calX + i * cellW + cellW / 2}" y="${calY + 34}" text-anchor="middle" fill="${p.text3}" font-size="9.5" font-weight="650">${d}</text>`;
  });

  // Draw span bars per week row so multi-week ranges wrap cleanly!
  let bars = "";
  for (let r = 0; r < rows; r++) {
    let runStart = -1;
    for (let c = 0; c <= 7; c++) {
      const cell = c < 7 ? cells[r * 7 + c] : null;
      const inSpan = Boolean(cell && cell.inMonth && cell.day >= startDay && cell.day <= endDay);
      if (inSpan && runStart === -1) runStart = c;
      if ((!inSpan || c === 7) && runStart !== -1) {
        const bx = calX + runStart * cellW + 5;
        const bw = (c - runStart) * cellW - 10;
        const by = calY + 42 + r * cellH + 3;
        bars += `<rect x="${bx}" y="${by}" width="${bw}" height="${cellH - 6}" rx="11" fill="${accentSoft}" stroke="${accentBorder}" stroke-width="1.3"/>`;
        runStart = -1;
      }
    }
  }

  let nums = "";
  cells.forEach((c, idx) => {
    const col = idx % 7;
    const row = Math.floor(idx / 7);
    const cx = calX + col * cellW + cellW / 2;
    const cy = calY + 42 + row * cellH + cellH / 2;
    const isEnd = c.inMonth && (c.day === startDay || c.day === endDay);
    const isMid = c.inMonth && c.day > startDay && c.day < endDay;
    if (isEnd) {
      nums += `<circle cx="${cx}" cy="${cy}" r="10.5" fill="${accent}"/>`;
    }
    nums += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="${isEnd ? "#ffffff" : isMid ? p.text : c.inMonth ? p.text2 : p.text3}" fill-opacity="${c.inMonth ? 1 : 0.28}" font-size="11.5" font-weight="${isEnd || isMid ? 700 : 500}">${c.day}</text>`;
  });

  const scheduleStatus = input.scheduleStatus ?? "ready";
  const noteText = hasTimedConflict
    ? conflicts.overlappingTimed.length === 1
      ? `Overlaps ${truncateVisual(primary.event.title, 26)} (${primary.overlapMinutes}m) · ${spanDays}d span`
      : `Overlaps ${conflicts.overlappingTimed.length} existing events during ${MONTH_SHORT[month]} ${startDay}–${endDay}`
    : conflicts.overlappingRangeCount > 0
      ? `Heads up: ${conflicts.overlappingRangeCount} existing ${conflicts.overlappingRangeCount === 1 ? "event falls" : "events fall"} during ${MONTH_SHORT[month]} ${startDay}–${endDay}`
      : scheduleStatus === "loading"
        ? `Checking schedule… · ${spanDays} consecutive days (${DOW_SHORT[input.startDate.getDay()]} – ${DOW_SHORT[occEnd.getDay()]})`
        : scheduleStatus === "error"
          ? `Schedule unavailable · ${spanDays} consecutive days (${DOW_SHORT[input.startDate.getDay()]} – ${DOW_SHORT[occEnd.getDay()]})`
          : scheduleStatus === "partial"
            ? `Schedule partially loaded · ${spanDays} consecutive days (${DOW_SHORT[input.startDate.getDay()]} – ${DOW_SHORT[occEnd.getDay()]})`
            : `Clear stretch · ${spanDays} consecutive days (${DOW_SHORT[input.startDate.getDay()]} – ${DOW_SHORT[occEnd.getDay()]})`;

  const dotColor =
    hasTimedConflict ||
    conflicts.overlappingRangeCount > 0 ||
    scheduleStatus === "error" ||
    scheduleStatus === "partial"
      ? p.amber
      : scheduleStatus === "loading"
        ? p.text3
        : p.purple;

  const ctxNote = `
    <rect x="4" y="${H - 30}" width="${W - 8}" height="24" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="${H - 18}" r="3.5" fill="${dotColor}"/>
    <text x="28" y="${H - 14}" fill="${p.text2}" font-size="10.8">${escapeXml(noteText)}</text>
  `;

  return svgWrap(W, H, p, top + grid + bars + nums + ctxNote);
}

function renderCrossMonthSvg(input: VizInput, p: Palette, now: Date, conflicts: ConflictAnalysis): string {
  const W = 560;
  const H = 304;
  const occEnd = getDraftOccupiedEndDay(input.startDate, input.endDate, input.isAllDay);
  const spanDays = Math.max(2, diffCalendarDays(input.startDate, occEnd) + 1);
  const hasTimedConflict = !input.isAllDay && conflicts.overlappingTimed.length > 0;
  const primary = conflicts.overlappingTimed[0];
  const accent = hasTimedConflict ? p.amber : p.coral;
  const accentSoft = hasTimedConflict ? p.amberSoft : p.coralSoft;
  const accentBorder = hasTimedConflict ? p.amberBorder : p.coralBorder;
  const badge = hasTimedConflict
    ? conflicts.overlappingTimed.length === 1
      ? `${primary.overlapMinutes}m Overlap`
      : `${conflicts.overlappingTimed.length} Overlaps`
    : `${spanDays}d · Cross-Month`;

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  const startKey = formatLocalDateOnly(input.startDate);
  const endKey = formatLocalDateOnly(occEnd);
  const todayKey = formatLocalDateOnly(now);

  function renderMiniMonth(x0: number, y0: number, year: number, month: number): string {
    const w = 236;
    const innerW = w - 16;
    const cw = innerW / 7;
    const cells = getMonthCells(year, month);
    const rows = cells.length / 7;
    const ch = rows > 5 ? 22 : 25;

    let out = `
      <rect x="${x0}" y="${y0}" width="${w}" height="192" rx="12" fill="${p.surface}" stroke="${p.border}"/>
      <text x="${x0 + 12}" y="${y0 + 22}" fill="${p.text}" font-size="12" font-weight="650">${MONTH_NAMES[month]} ${year}</text>
    `;
    ["S", "M", "T", "W", "T", "F", "S"].forEach((d, i) => {
      out += `<text x="${x0 + 8 + i * cw + cw / 2}" y="${y0 + 38}" text-anchor="middle" fill="${p.text3}" font-size="9" font-weight="600">${d}</text>`;
    });

    for (let r = 0; r < rows; r++) {
      let runStart = -1;
      for (let c = 0; c <= 7; c++) {
        const cell = c < 7 ? cells[r * 7 + c] : null;
        const on = Boolean(cell && cell.inMonth && cell.dateKey >= startKey && cell.dateKey <= endKey);
        if (on && runStart === -1) runStart = c;
        if ((!on || c === 7) && runStart !== -1) {
          const rx = x0 + 8 + runStart * cw + 2;
          const rw = (c - runStart) * cw - 4;
          const ry = y0 + 44 + r * ch + 2;
          out += `<rect x="${rx}" y="${ry}" width="${rw}" height="${ch - 4}" rx="8" fill="${accentSoft}" stroke="${accentBorder}"/>`;
          runStart = -1;
        }
      }
    }

    cells.forEach((cell, idx) => {
      const col = idx % 7;
      const row = Math.floor(idx / 7);
      const cx = x0 + 8 + col * cw + cw / 2;
      const cy = y0 + 44 + row * ch + ch / 2;
      const on = cell.inMonth && cell.dateKey >= startKey && cell.dateKey <= endKey;
      const isEndpoint = cell.inMonth && (cell.dateKey === startKey || cell.dateKey === endKey);
      const isToday = cell.inMonth && cell.dateKey === todayKey;

      if (isToday && !isEndpoint) {
        out += `<circle cx="${cx}" cy="${cy}" r="8.5" fill="none" stroke="${p.text3}" stroke-dasharray="2 2"/>`;
      }
      if (isEndpoint) {
        out += `<circle cx="${cx}" cy="${cy}" r="9.5" fill="${accent}"/>`;
      }
      const fill = isEndpoint ? "#ffffff" : on ? p.text : cell.inMonth ? p.text2 : p.text3;
      out += `<text x="${cx}" y="${cy + 3.5}" text-anchor="middle" fill="${fill}" fill-opacity="${cell.inMonth ? 1 : 0.25}" font-size="10.5" font-weight="${on ? 700 : 500}">${cell.day}</text>`;
    });
    return out;
  }

  const leftM = renderMiniMonth(4, 66, input.startDate.getFullYear(), input.startDate.getMonth());
  const rightM = renderMiniMonth(W - 240, 66, occEnd.getFullYear(), occEnd.getMonth());
  const bridgeLbl =
    occEnd.getFullYear() !== input.startDate.getFullYear()
      ? String(occEnd.getFullYear())
      : MONTH_SHORT[occEnd.getMonth()];

  const bridge = `
    <path d="M248 162 H310" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M304 157 L310 162 L304 167" fill="none" stroke="${accent}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="280" y="150" text-anchor="middle" fill="${p.text3}" font-size="9.5" font-weight="650">${bridgeLbl}</text>
  `;

  const scheduleStatus = input.scheduleStatus ?? "ready";
  const rangeLabel = `${MONTH_SHORT[input.startDate.getMonth()]} ${input.startDate.getDate()}–${MONTH_SHORT[occEnd.getMonth()]} ${occEnd.getDate()}`;
  const noteText = hasTimedConflict
    ? conflicts.overlappingTimed.length === 1
      ? `Overlaps ${truncateVisual(primary.event.title, 26)} (${primary.overlapMinutes}m) · ${rangeLabel}`
      : `Overlaps ${conflicts.overlappingTimed.length} existing events during ${rangeLabel}`
    : conflicts.overlappingRangeCount > 0
      ? `Heads up: ${conflicts.overlappingRangeCount} existing ${conflicts.overlappingRangeCount === 1 ? "event falls" : "events fall"} during ${rangeLabel}`
      : scheduleStatus === "loading"
        ? `Checking schedule… · ${spanDays} days (${rangeLabel})`
        : scheduleStatus === "error"
          ? `Schedule unavailable · ${spanDays} days (${rangeLabel})`
          : scheduleStatus === "partial"
            ? `Schedule partially loaded · ${spanDays} days (${rangeLabel})`
            : `Clear stretch · ${spanDays} days (${rangeLabel})`;
  const dotColor =
    hasTimedConflict ||
    conflicts.overlappingRangeCount > 0 ||
    scheduleStatus === "error" ||
    scheduleStatus === "partial"
      ? p.amber
      : scheduleStatus === "loading"
        ? p.text3
        : p.coral;
  const ctxNote = `
    <rect x="4" y="${H - 30}" width="${W - 8}" height="24" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="${H - 18}" r="3.5" fill="${dotColor}"/>
    <text x="28" y="${H - 14}" fill="${p.text2}" font-size="10.8">${escapeXml(noteText)}</text>
  `;

  return svgWrap(W, H, p, top + leftM + rightM + bridge + ctxNote);
}

function renderFarOutSvg(input: VizInput, p: Palette, now: Date, conflicts: ConflictAnalysis): string {
  const W = 560;
  const H = 326;
  const hasConflict = !input.isAllDay && conflicts.overlappingTimed.length > 0;
  const accent = hasConflict ? p.amber : p.blue;
  const accentSoft = hasConflict ? p.amberSoft : p.blueSoft;
  const accentBorder = hasConflict ? p.amberBorder : p.blueBorder;
  const badge = hasConflict
    ? conflicts.overlappingTimed.length === 1
      ? `${conflicts.overlappingTimed[0].overlapMinutes}m Overlap`
      : `${conflicts.overlappingTimed.length} Overlaps`
    : formatRelativeBadge(input.startDate, input.endDate, input.isAllDay, now);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  const year = input.startDate.getFullYear();
  const month = input.startDate.getMonth();
  const targetDay = input.startDate.getDate();
  const targetKey = formatLocalDateOnly(input.startDate);

  const strip = renderHorizonStripSvg({
    now,
    targetYear: year,
    targetMonth: month,
    accent,
    accentSoft,
    p,
    W,
    sy: 62,
  });

  const geom = getMonthGridGeometry(year, month, "far");
  const { cells, calX, calY, cellW, cellCenter } = geom;

  const ms = input.monthSlide ?? null;
  const sameMonthSlide = Boolean(ms && ms.crossMonthDir === 0 && ms.slideT < 0.999);
  const toIdx = cells.findIndex((c) => c.dateKey === targetKey);
  const fromIdx = sameMonthSlide ? cells.findIndex((c) => c.dateKey === ms!.fromDayKey) : -1;
  const hasPillSlide = sameMonthSlide && toIdx >= 0 && fromIdx >= 0 && toIdx !== fromIdx;

  let grid = `<text x="${calX}" y="${calY + 12}" fill="${p.text}" font-size="12.5" font-weight="650">${MONTH_NAMES[month]} ${year}</text>`;
  ["S", "M", "T", "W", "T", "F", "S"].forEach((d, i) => {
    grid += `<text x="${calX + i * cellW + cellW / 2}" y="${calY + 28}" text-anchor="middle" fill="${p.text3}" font-size="9.5" font-weight="600">${d}</text>`;
  });

  cells.forEach((c, idx) => {
    const { cx, cy } = cellCenter(idx);
    const isTarget = c.inMonth && c.day === targetDay;
    if (isTarget && !hasPillSlide) {
      grid += `<rect x="${(cx - 14).toFixed(1)}" y="${(cy - 10).toFixed(1)}" width="28" height="20" rx="7" fill="${accent}"/>`;
      grid += `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="11.5" font-weight="700">${c.day}</text>`;
    } else {
      grid += `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="${c.inMonth ? p.text2 : p.text3}" fill-opacity="${c.inMonth ? 1 : 0.25}" font-size="11">${c.day}</text>`;
    }
  });

  if (hasPillSlide) {
    const fromC = cellCenter(fromIdx);
    const toC = cellCenter(toIdx);
    const t = clamp01(ms!.slideT);
    const px = fromC.cx + (toC.cx - fromC.cx) * t;
    const py = fromC.cy + (toC.cy - fromC.cy) * t;
    grid += `<rect x="${(px - 14).toFixed(1)}" y="${(py - 10).toFixed(1)}" width="28" height="20" rx="7" fill="${accent}"/>`;
    grid += `<text x="${px.toFixed(1)}" y="${(py + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="11.5" font-weight="700">${t < 0.45 ? cells[fromIdx].day : targetDay}</text>`;
  }

  if (ms && ms.crossMonthDir !== 0 && ms.slideT < 0.999) {
    const dx = ms.crossMonthDir * 28 * (1 - clamp01(ms.slideT));
    const op = 0.35 + 0.65 * clamp01(ms.slideT);
    grid = `<g transform="translate(${dx.toFixed(1)}, 0)" opacity="${op.toFixed(3)}">${grid}</g>`;
  }

  const rx = 348;
  const rw = W - rx - 4;
  const guard = renderFarSummaryPanelSvg({
    rx,
    calY,
    rw,
    targetDate: input.startDate,
    now,
    input,
    accent,
    hasConflict,
    conflicts,
    p,
  });

  const scheduleStatus = input.scheduleStatus ?? "ready";
  const footer = buildMonthFooter(
    input.isAllDay,
    scheduleStatus,
    hasConflict,
    conflicts.nextFreeStart,
    p,
    accent,
    W,
    H,
  );

  return svgWrap(W, H, p, top + strip + grid + guard + footer);
}

/**
 * Spatial Week (timed or all-day) <-> Target Month camera zoom morph (560x326).
 * Keeps the target event card/pill continuously visible and anchored while zooming
 * between the 7-day rolling week grid and the full Month calendar + summary card.
 */
function renderWeekMonthMorphSvg(
  input: VizInput,
  p: Palette,
  now: Date,
  dayEventCount: number,
  conflicts: ConflictAnalysis,
  morph: WeekMonthMorphTransition,
): string {
  const W = 560;
  const H = 326;
  const morphT = clamp01(morph.morphT);
  const slideT = clamp01(morph.slideT);

  const weekAccent = morph.weekMode === "allday" ? p.coral : p.blue;
  const weekAccentSoft = morph.weekMode === "allday" ? p.coralSoft : p.blueSoft;
  const weekAccentBorder = morph.weekMode === "allday" ? p.coralBorder : p.blueBorder;

  const monthAccent = morph.monthSideConflict ? p.amber : p.indigo;
  const monthAccentSoft = morph.monthSideConflict ? p.amberSoft : p.indigoSoft;
  const monthAccentBorder = morph.monthSideConflict ? p.amberBorder : p.indigoBorder;

  const accent = lerpColor(weekAccent, monthAccent, morphT);
  const accentSoft = lerpColor(weekAccentSoft, monthAccentSoft, morphT);
  const accentBorder = lerpColor(weekAccentBorder, monthAccentBorder, morphT);

  const badge =
    morph.monthSideConflict && morphT >= 0.5 && morph.overlapLabel
      ? morph.overlapLabel
      : formatRelativeBadge(input.startDate, input.endDate, input.isAllDay, now);

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  // Month-side geometry (using the month-side date so the calendar always shows the target month)
  const monthDate = parseDateInput(morph.monthDayKey, true);
  const mYear = monthDate.getFullYear();
  const mMonth = monthDate.getMonth();
  const monthGeom = getMonthGridGeometry(mYear, mMonth, "month");
  const { cells, calX, calY, calW, cellW, cellH, cellCenter } = monthGeom;
  const todayKey = formatLocalDateOnly(now);

  const monthTargetIdx = Math.max(
    0,
    cells.findIndex((c) => c.dateKey === morph.monthDayKey),
  );
  const monthTargetPos = cellCenter(monthTargetIdx);

  // When returning Month -> Week, if the destination weekDayKey is ALSO in this month grid,
  // glide the pill cleanly across the month grid to that cell before blooming into Week view!
  const weekDestInMonthIdx = cells.findIndex((c) => c.dateKey === morph.weekDayKey);
  const monthAnchorPos =
    morph.direction === "month-to-week" && weekDestInMonthIdx >= 0
      ? (() => {
          const destPos = cellCenter(weekDestInMonthIdx);
          return {
            cx: monthTargetPos.cx + (destPos.cx - monthTargetPos.cx) * slideT,
            cy: monthTargetPos.cy + (destPos.cy - monthTargetPos.cy) * slideT,
            row: destPos.row,
            dayNum: slideT < 0.45 ? monthDate.getDate() : parseDateInput(morph.weekDayKey, true).getDate(),
          };
        })()
      : {
          cx: monthTargetPos.cx,
          cy: monthTargetPos.cy,
          row: monthTargetPos.row,
          dayNum: monthDate.getDate(),
        };

  // Week-side geometry (anchored on weekDayKey so it matches renderWeekTimedSvg / renderWeekAllDaySvg identically)
  const weekDate = parseDateInput(morph.weekDayKey, true);
  const windowOrigin = computeRollingWeekOrigin(weekDate, now);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(windowOrigin, i);
    const key = formatLocalDateOnly(d);
    return {
      date: d,
      key,
      dow: DOW_UPPER[d.getDay()],
      num: d.getDate(),
      today: key === todayKey,
      wknd: d.getDay() === 0 || d.getDay() === 6,
    };
  });
  const weekCol = Math.max(0, Math.min(6, diffCalendarDays(windowOrigin, weekDate)));

  // Compute exact Week card rectangle & Week layer SVG (with full Week ghost titles / All-Day chrome, P3 #2).
  const weekLayerOpacity = clamp01(1 - morphT * 1.45);
  let weekLayerSvg = "";
  let weekCardX = 0;
  let weekCardY = 0;
  let weekCardW = 68;
  let weekCardH = 44;
  let weekCardRx = 6;

  if (morph.weekMode === "timed") {
    const leftPad = 36;
    const rightPad = 4;
    const colW = (W - leftPad - rightPad) / 7;
    const hdrY = 66;
    const gridTop = 100;
    const usableH = 208;
    const axis = computeWeekWallClockTimeAxis(morph.visualStartDate, morph.visualEndDate, input.timeAxis, 8);
    const winStart = axis.startHour;
    const winSpan = Math.max(4, axis.endHour - axis.startHour);
    const rowH = usableH / winSpan;
    const yAt = (hr: number) => gridTop + (hr - winStart) * rowH;

    const nudgeDelta =
      morph.direction === "week-to-month" ? Math.sign(diffCalendarDays(weekDate, monthDate)) * 0.25 * slideT : 0;
    const targetRect = computeClampedWeekTargetRect(
      morph.visualStartDate,
      morph.visualEndDate,
      weekDate,
      winStart,
      winSpan,
      gridTop,
      usableH,
    );
    weekCardX = leftPad + (weekCol + nudgeDelta) * colW + 3;
    weekCardY = targetRect.fy;
    weekCardW = colW - 6;
    weekCardH = targetRect.fh;
    weekCardRx = 6;

    if (weekLayerOpacity > 0.01) {
      let cols = `<rect x="${(leftPad + weekCol * colW + 2).toFixed(1)}" y="${hdrY - 4}" width="${(colW - 4).toFixed(1)}" height="${usableH + gridTop - hdrY + 8}" rx="8" fill="${p.blueSoft}" fill-opacity="0.36"/>`;
      weekDays.forEach((day, idx) => {
        const x = leftPad + idx * colW;
        const isTarget = idx === weekCol;
        if (!isTarget && day.wknd) {
          cols += `<rect x="${(x + 2).toFixed(1)}" y="${gridTop}" width="${(colW - 4).toFixed(1)}" height="${usableH}" rx="6" fill="${p.weekendBg}"/>`;
        }
        cols += `<text x="${(x + colW / 2).toFixed(1)}" y="${hdrY + 8}" text-anchor="middle" fill="${isTarget ? p.blue : p.text3}" font-size="9.5" font-weight="650">${day.dow}</text>`;
        if (isTarget) {
          cols += `<circle cx="${(x + colW / 2).toFixed(1)}" cy="${hdrY + 22}" r="10" fill="${p.blue}"/>`;
          cols += `<text x="${(x + colW / 2).toFixed(1)}" y="${hdrY + 26}" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700">${day.num}</text>`;
        } else if (day.today) {
          cols += `<circle cx="${(x + colW / 2).toFixed(1)}" cy="${hdrY + 22}" r="10" fill="${p.todayBg}" stroke="${p.todayRing}" stroke-width="1"/>`;
          cols += `<text x="${(x + colW / 2).toFixed(1)}" y="${hdrY + 26}" text-anchor="middle" fill="${p.coral}" font-size="11" font-weight="700">${day.num}</text>`;
        } else {
          cols += `<text x="${(x + colW / 2).toFixed(1)}" y="${hdrY + 26}" text-anchor="middle" fill="${p.text2}" font-size="11.5" font-weight="550">${day.num}</text>`;
        }
        if (idx > 0) {
          cols += `<line x1="${x.toFixed(1)}" y1="${gridTop}" x2="${x.toFixed(1)}" y2="${gridTop + usableH}" stroke="${p.gridLineSoft}"/>`;
        }
      });

      let hours = "";
      for (let i = 0; i <= winSpan; i++) {
        const hr = winStart + i;
        const y = gridTop + i * rowH;
        const lbl = formatWallClockHourLabel(hr, true);
        hours += `<text x="${leftPad - 8}" y="${y + 4}" text-anchor="end" fill="${p.text3}" font-size="9.5">${escapeXml(lbl)}</text>`;
        hours += `<line x1="${leftPad}" y1="${y}" x2="${W - rightPad}" y2="${y}" stroke="${p.gridLineSoft}"/>`;
      }

      const ghostLayout = layoutWeekTimedGhosts({
        existingEvents: input.existingEvents,
        days: weekDays,
        winStart,
        winSpan,
        gridTop,
        usableH,
        yAt,
        colX: (colIdx) => leftPad + colIdx * colW,
        colW,
      });
      const ghosts = renderWeekTimedGhostsSvg(ghostLayout, p);

      const targetBandY = calY + 42 + monthAnchorPos.row * cellH + cellH / 2;
      const sx = 1 + (calW / (W - leftPad - rightPad) - 1) * morphT;
      const sy = 1 + (0.28 - 1) * morphT;
      const pivotX = weekCardX + weekCardW / 2;
      const pivotY = weekCardY + weekCardH / 2;
      const destX = monthAnchorPos.cx;
      const destY = targetBandY;
      const tx = (destX - pivotX) * morphT;
      const ty = (destY - pivotY) * morphT;
      weekLayerSvg = `<g opacity="${weekLayerOpacity.toFixed(3)}" transform="translate(${(pivotX + tx).toFixed(1)}, ${(pivotY + ty).toFixed(1)}) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) translate(${(-pivotX).toFixed(1)}, ${(-pivotY).toFixed(1)})">${cols}${hours}${ghosts}</g>`;
    }
  } else {
    const pad = 4;
    const gap = 8;
    const cardW = (W - pad * 2 - gap * 6) / 7;
    const cardY = 74;
    const cardH = 198;
    weekCardX = pad + weekCol * (cardW + gap);
    weekCardY = cardY;
    weekCardW = cardW;
    weekCardH = cardH;
    weekCardRx = 12;

    if (weekLayerOpacity > 0.01) {
      let cards = "";
      weekDays.forEach((day, idx) => {
        if (idx === weekCol) return;
        const x = pad + idx * (cardW + gap);
        const bg = day.today ? p.surface2 : p.surface;
        const brd = day.today ? p.todayRing : p.border;
        const actualBusy = countEventsOnDay(day.key, input.existingEvents);
        const dotCount = Math.min(4, actualBusy);
        cards += `
          <rect x="${x.toFixed(1)}" y="${cardY}" width="${cardW.toFixed(1)}" height="${cardH}" rx="12" fill="${bg}" stroke="${brd}"/>
          <text x="${(x + cardW / 2).toFixed(1)}" y="${cardY + 30}" text-anchor="middle" fill="${p.text3}" font-size="10" font-weight="650">${day.dow}</text>
          <text x="${(x + cardW / 2).toFixed(1)}" y="${cardY + 72}" text-anchor="middle" fill="${p.text2}" font-size="24" font-weight="700">${day.num}</text>
          ${day.today ? `<text x="${(x + cardW / 2).toFixed(1)}" y="${cardY + 104}" text-anchor="middle" fill="${p.coral}" font-size="9" font-weight="650">TODAY</text>` : ""}
        `;
        if (dotCount > 0) {
          const span = (dotCount - 1) * 7;
          for (let b = 0; b < dotCount; b++) {
            const dx = x + cardW / 2 - span / 2 + b * 7;
            cards += `<circle cx="${dx.toFixed(1)}" cy="${cardY + 148}" r="2.4" fill="${p.text3}" fill-opacity="0.78"/>`;
          }
        }
      });
      const sx = 1 + (calW / (W - 8) - 1) * morphT;
      const sy = 1 + (0.28 - 1) * morphT;
      const pivotX = weekCardX + weekCardW / 2;
      const pivotY = weekCardY + weekCardH / 2;
      const tx = (monthAnchorPos.cx - pivotX) * morphT;
      const ty = (monthAnchorPos.cy - pivotY) * morphT;
      weekLayerSvg = `<g opacity="${weekLayerOpacity.toFixed(3)}" transform="translate(${(pivotX + tx).toFixed(1)}, ${(pivotY + ty).toFixed(1)}) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) translate(${(-pivotX).toFixed(1)}, ${(-pivotY).toFixed(1)})">${cards}</g>`;
    }
  }

  // Month grid layer zooming smoothly around monthAnchorPos
  const monthGridOpacity = clamp01((morphT - 0.1) / 0.65);
  let monthLayerSvg = "";
  if (monthGridOpacity > 0.01) {
    const mScale = 1 + (1 - morphT) * 0.42;
    let grid = `<text x="${calX}" y="${calY + 14}" fill="${p.text}" font-size="13" font-weight="650">${MONTH_NAMES[mMonth]} ${mYear}</text>`;
    ["S", "M", "T", "W", "T", "F", "S"].forEach((d, i) => {
      grid += `<text x="${(calX + i * cellW + cellW / 2).toFixed(1)}" y="${calY + 34}" text-anchor="middle" fill="${p.text3}" font-size="10" font-weight="600">${d}</text>`;
    });
    cells.forEach((c, idx) => {
      const { cx, cy } = cellCenter(idx);
      const isToday = c.dateKey === todayKey;
      if (isToday) {
        grid += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10" fill="${p.todayBg}" stroke="${p.todayRing}" stroke-width="1"/>`;
      }
      grid += `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="${isToday ? p.coral : c.inMonth ? p.text2 : p.text3}" fill-opacity="${c.inMonth ? 1 : 0.3}" font-size="11.5" font-weight="${isToday ? 700 : 500}">${c.day}</text>`;
      if (c.inMonth && countEventsOnDay(c.dateKey, input.existingEvents) > 0) {
        grid += `<circle cx="${cx.toFixed(1)}" cy="${(cy + 10).toFixed(1)}" r="1.7" fill="${p.text3}" fill-opacity="0.7"/>`;
      }
    });
    monthLayerSvg = `<g opacity="${monthGridOpacity.toFixed(3)}" transform="translate(${monthAnchorPos.cx.toFixed(1)}, ${monthAnchorPos.cy.toFixed(1)}) scale(${mScale.toFixed(3)}) translate(${(-monthAnchorPos.cx).toFixed(1)}, ${(-monthAnchorPos.cy).toFixed(1)})">${grid}</g>`;
  }

  // Right summary panel gliding in from right (or out to right when going Month -> Week)
  const panelT = easeOutCubic(clamp01((morphT - 0.32) / 0.68));
  let rightPanelSvg = "";
  if (panelT > 0.01) {
    const rx = 362;
    const rw = W - rx - 4;
    const panelDx = 26 * (1 - panelT);
    const panelBody = renderMonthSummaryPanelSvg({
      rx,
      calY,
      rw,
      targetDate: monthDate,
      now,
      input,
      accent: monthAccent,
      hasConflict: morph.monthSideConflict,
      conflicts,
      dayEventCount,
      p,
    });
    rightPanelSvg = `<g opacity="${panelT.toFixed(3)}" transform="translate(${panelDx.toFixed(1)}, 0)">${panelBody}</g>`;
  }

  // Hero Element: Continuous morph from Week event card <-> Month target date pill!
  const pillX = monthAnchorPos.cx - 15;
  const pillY = monthAnchorPos.cy - 11;
  const pillW = 30;
  const pillH = 22;
  const hx = weekCardX + (pillX - weekCardX) * morphT;
  const hy = weekCardY + (pillY - weekCardY) * morphT;
  const hw = weekCardW + (pillW - weekCardW) * morphT;
  const hh = weekCardH + (pillH - weekCardH) * morphT;
  const hrx = weekCardRx + (7 - weekCardRx) * morphT;

  const heroFill =
    morph.weekMode === "allday" ? lerpColor(p.coralSoft, monthAccent, morphT) : lerpColor(p.blue, monthAccent, morphT);
  const heroStroke =
    morph.weekMode === "allday"
      ? lerpColor(p.coralBorder, monthAccent, morphT)
      : lerpColor(p.blue, monthAccent, morphT);
  const weekLblOp = clamp01((0.48 - morphT) / 0.24);
  const pillLblOp = clamp01((morphT - 0.45) / 0.28);

  let heroSvg = `
    <rect x="${hx.toFixed(1)}" y="${hy.toFixed(1)}" width="${hw.toFixed(1)}" height="${hh.toFixed(1)}" rx="${hrx.toFixed(1)}" fill="${heroFill}" stroke="${heroStroke}" stroke-width="${morph.weekMode === "allday" ? (1.6 - 0.6 * morphT).toFixed(1) : "0.5"}"/>
  `;
  if (weekLblOp > 0.01) {
    if (morph.weekMode === "timed") {
      heroSvg += `
        <g opacity="${weekLblOp.toFixed(3)}">
          <text x="${(hx + 6).toFixed(1)}" y="${(hy + 12.5).toFixed(1)}" fill="#ffffff" font-size="9.2" font-weight="700">${escapeXml(truncateVisual(input.title, 8))}</text>
          ${hh >= 23 ? `<text x="${(hx + 6).toFixed(1)}" y="${(hy + 22.5).toFixed(1)}" fill="rgba(255,255,255,0.9)" font-size="8.1">${formatCompactTime(morph.visualStartDate)}</text>` : ""}
        </g>
      `;
    } else {
      const targetBusy = Math.min(4, countEventsOnDay(morph.weekDayKey, input.existingEvents));
      let dots = "";
      if (targetBusy > 0 && hh >= 150) {
        const span = (targetBusy - 1) * 7;
        for (let b = 0; b < targetBusy; b++) {
          dots += `<circle cx="${(hx + hw / 2 - span / 2 + b * 7).toFixed(1)}" cy="${(hy + 148).toFixed(1)}" r="2.4" fill="${p.coral}" fill-opacity="0.78"/>`;
        }
      }
      heroSvg += `
        <g opacity="${weekLblOp.toFixed(3)}">
          <text x="${(hx + hw / 2).toFixed(1)}" y="${(hy + 30).toFixed(1)}" text-anchor="middle" fill="${p.coral}" font-size="10" font-weight="650">${DOW_UPPER[weekDate.getDay()]}</text>
          <text x="${(hx + hw / 2).toFixed(1)}" y="${(hy + 72).toFixed(1)}" text-anchor="middle" fill="${p.text}" font-size="24" font-weight="700">${weekDate.getDate()}</text>
          ${hh >= 120 && hw >= 42 ? `<rect x="${(hx + 7).toFixed(1)}" y="${(hy + 94).toFixed(1)}" width="${(hw - 14).toFixed(1)}" height="20" rx="10" fill="${p.coral}"/><text x="${(hx + hw / 2).toFixed(1)}" y="${(hy + 107).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="8.8" font-weight="700">ALL DAY</text>` : ""}
          ${dots}
        </g>
      `;
    }
  }
  if (pillLblOp > 0.01) {
    heroSvg += `<text x="${(hx + hw / 2).toFixed(1)}" y="${(hy + hh / 2 + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" fill-opacity="${pillLblOp.toFixed(3)}" font-size="12" font-weight="700">${monthAnchorPos.dayNum}</text>`;
  }

  // Footer smoothly fades in for Month view (and stays steady for All-day Week <-> Month)
  const footerOpacity = morph.weekMode === "allday" ? 1 : clamp01((morphT - 0.45) / 0.55);
  const scheduleStatus = input.scheduleStatus ?? "ready";
  const footerSvg =
    footerOpacity > 0.01
      ? `<g opacity="${footerOpacity.toFixed(3)}">${buildMonthFooter(input.isAllDay, scheduleStatus, morph.monthSideConflict, conflicts.nextFreeStart, p, accent, W, H)}</g>`
      : "";

  const defs = `<defs><clipPath id="wm-chart-clip"><rect x="0" y="54" width="${W}" height="${H - 54}"/></clipPath></defs>`;
  const clipped = `<g clip-path="url(#wm-chart-clip)">${weekLayerSvg}${monthLayerSvg}${rightPanelSvg}${heroSvg}</g>`;

  return svgWrap(W, H, p, defs + top + clipped + footerSvg);
}

/**
 * Spatial Month/Far <-> Single-Day Timeline camera zoom (560x326).
 * Zooms directly into or out of the target day cell on the Month/Far calendar
 * while morphing the date pill continuously into the Day Timeline event card,
 * using the exact shared Day scene geometry & Month/Far summary panel content (P2 #12).
 */
function renderMonthDayZoomSvg(
  input: VizInput,
  p: Palette,
  now: Date,
  dayEventCount: number,
  conflicts: ConflictAnalysis,
  zoom: MonthDayZoomTransition,
): string {
  const W = 560;
  const H = 326;
  const zoomT = clamp01(zoom.zoomT);

  const monthBaseAccent = zoom.daySideConflict ? p.amber : zoom.monthVariant === "far" ? p.blue : p.indigo;
  const monthBaseSoft = zoom.daySideConflict ? p.amberSoft : zoom.monthVariant === "far" ? p.blueSoft : p.indigoSoft;
  const monthBaseBorder = zoom.daySideConflict
    ? p.amberBorder
    : zoom.monthVariant === "far"
      ? p.blueBorder
      : p.indigoBorder;

  const dayAccent = zoom.daySideConflict ? p.amber : p.emerald;
  const dayAccentSoft = zoom.daySideConflict ? p.amberSoft : p.emeraldSoft;
  const dayAccentBorder = zoom.daySideConflict ? p.amberBorder : p.emeraldBorder;

  const accent = lerpColor(monthBaseAccent, dayAccent, zoomT);
  const accentSoft = lerpColor(monthBaseSoft, dayAccentSoft, zoomT);
  const accentBorder = lerpColor(monthBaseBorder, dayAccentBorder, zoomT);

  const badge =
    zoom.daySideConflict && zoom.overlapLabel
      ? zoom.overlapLabel
      : formatRelativeBadge(input.startDate, input.endDate, false, now);

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, false, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  // Month-side cell geometry
  const monthDate = parseDateInput(zoom.monthDayKey, true);
  const mYear = monthDate.getFullYear();
  const mMonth = monthDate.getMonth();
  const mGeom = getMonthGridGeometry(mYear, mMonth, zoom.monthVariant);
  const { cells, calX, calY, cellW, cellCenter } = mGeom;
  const todayKey = formatLocalDateOnly(now);

  const monthIdx = Math.max(
    0,
    cells.findIndex((c) => c.dateKey === zoom.monthDayKey),
  );
  const cellPos = cellCenter(monthIdx);
  const pillW = zoom.monthVariant === "far" ? 28 : 30;
  const pillH = zoom.monthVariant === "far" ? 20 : 22;
  const pillX = cellPos.cx - pillW / 2;
  const pillY = cellPos.cy - pillH / 2;

  // Month layer zooming IN around cellPos and fading out (with full Month/Far summary content!)
  const monthOpacity = clamp01(1 - zoomT * 1.65);
  let monthLayerSvg = "";
  if (monthOpacity > 0.01) {
    const mScale = 1 + zoomT * 0.65;
    const strip =
      zoom.monthVariant === "far"
        ? renderHorizonStripSvg({
            now,
            targetYear: mYear,
            targetMonth: mMonth,
            accent: monthBaseAccent,
            accentSoft: monthBaseSoft,
            p,
            W,
            sy: 62,
          })
        : "";

    let grid = `<text x="${calX}" y="${calY + (zoom.monthVariant === "far" ? 12 : 14)}" fill="${p.text}" font-size="13" font-weight="650">${MONTH_NAMES[mMonth]} ${mYear}</text>`;
    ["S", "M", "T", "W", "T", "F", "S"].forEach((d, i) => {
      grid += `<text x="${(calX + i * cellW + cellW / 2).toFixed(1)}" y="${calY + (zoom.monthVariant === "far" ? 28 : 34)}" text-anchor="middle" fill="${p.text3}" font-size="10" font-weight="600">${d}</text>`;
    });
    cells.forEach((c, idx) => {
      const { cx, cy } = cellCenter(idx);
      const isToday = c.dateKey === todayKey;
      if (isToday && zoom.monthVariant === "month") {
        grid += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10" fill="${p.todayBg}" stroke="${p.todayRing}" stroke-width="1"/>`;
      }
      grid += `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="${isToday && zoom.monthVariant === "month" ? p.coral : c.inMonth ? p.text2 : p.text3}" fill-opacity="${c.inMonth ? 1 : 0.3}" font-size="11.5" font-weight="${isToday ? 700 : 500}">${c.day}</text>`;
      if (zoom.monthVariant === "month" && c.inMonth && countEventsOnDay(c.dateKey, input.existingEvents) > 0) {
        grid += `<circle cx="${cx.toFixed(1)}" cy="${(cy + 10).toFixed(1)}" r="1.7" fill="${p.text3}" fill-opacity="0.7"/>`;
      }
    });

    const rx = zoom.monthVariant === "far" ? 348 : 362;
    const rw = W - rx - 4;
    const panelDx = 26 * zoomT;
    const summaryContent =
      zoom.monthVariant === "far"
        ? renderFarSummaryPanelSvg({
            rx,
            calY,
            rw,
            targetDate: monthDate,
            now,
            input,
            accent: monthBaseAccent,
            hasConflict: zoom.daySideConflict,
            conflicts,
            p,
          })
        : renderMonthSummaryPanelSvg({
            rx,
            calY,
            rw,
            targetDate: monthDate,
            now,
            input,
            accent: monthBaseAccent,
            hasConflict: zoom.daySideConflict,
            conflicts,
            dayEventCount,
            p,
          });
    const rightCard = `<g transform="translate(${panelDx.toFixed(1)}, 0)">${summaryContent}</g>`;

    monthLayerSvg = `
      <g opacity="${monthOpacity.toFixed(3)}">
        ${strip}
        <g transform="translate(${cellPos.cx.toFixed(1)}, ${cellPos.cy.toFixed(1)}) scale(${mScale.toFixed(3)}) translate(${(-cellPos.cx).toFixed(1)}, ${(-cellPos.cy).toFixed(1)})">${grid}</g>
        ${rightCard}
      </g>
    `;
  }

  // Exact shared Day Timeline geometry so penultimate frame matches steady Day View identically!
  const zoomDayDate = parseDateInput(zoom.dayKey, true);
  const splitKeys = new Set(zoom.splitEventKeys);
  const dayGeom = computeDaySceneGeometry({
    input,
    dayDate: zoomDayDate,
    visualStart: zoom.visualStartDate,
    visualEnd: zoom.visualEndDate,
    splitT: zoom.daySideConflict ? 1 : 0,
    splitKeys: zoom.daySideConflict ? splitKeys : new Set<string>(),
  });
  const {
    winStart,
    winEnd,
    winSpan,
    yAtHr,
    newX: targetCardX,
    newW: targetCardW,
    yNew1: targetCardY,
    newH: targetCardH,
    yNew2: targetCardY2,
    dayExisting: zoomExisting,
  } = dayGeom;

  let clipDefs = `<clipPath id="md-chart-clip"><rect x="0" y="54" width="${W}" height="${H - 88}"/></clipPath>`;
  const hatchOpacity = zoom.daySideConflict ? clamp01((zoomT - 0.35) / 0.65) : 0;
  const newCardOverlaps: Array<{ top: number; bot: number }> = [];

  // Day layer expanding cleanly from slight zoom-out (0.88 -> 1.0) with full conflict hatching
  const dayOpacity = clamp01((zoomT - 0.16) / 0.65);
  let dayLayerSvg = "";
  if (dayOpacity > 0.01) {
    let lines = "";
    const step = winSpan > 9 ? 2 : 1;
    for (let hr = winStart; hr <= winEnd; hr += step) {
      const y = yAtHr(hr);
      const lbl = formatAxisHourLabel(zoomDayDate, hr, false);
      lines += `<text x="44" y="${y + 4}" text-anchor="end" fill="${p.text3}" font-size="10.5">${escapeXml(lbl)}</text>`;
      lines += `<line x1="56" y1="${y}" x2="${W - 4}" y2="${y}" stroke="${p.gridLineSoft}"/>`;
    }

    let existingSvg = "";
    let hatchIdx = 0;
    for (const item of zoomExisting) {
      if (item.opacity <= 0.01 || item.w < 2) continue;
      const exTime = item.timeLabel;
      const cardRx = dayCardRadius(item.h);
      const ovTop = Math.max(item.y1, targetCardY);
      const ovBot = Math.min(item.y2, targetCardY2);
      let hatchRect = "";
      if (item.isSplit && hatchOpacity > 0.01 && ovBot > ovTop + 1) {
        const cid = `md-clip-ex-${hatchIdx++}`;
        clipDefs += `<clipPath id="${cid}"><rect x="${item.x.toFixed(1)}" y="${item.y1.toFixed(1)}" width="${item.w.toFixed(1)}" height="${item.h.toFixed(1)}" rx="${cardRx}"/></clipPath>`;
        hatchRect = `<rect x="${item.x.toFixed(1)}" y="${ovTop.toFixed(1)}" width="${item.w.toFixed(1)}" height="${(ovBot - ovTop).toFixed(1)}" fill="url(#cf-hatch)" fill-opacity="${hatchOpacity.toFixed(2)}" clip-path="url(#${cid})"/>`;
        newCardOverlaps.push({ top: ovTop, bot: ovBot });
      }
      const dashAttr = item.isFree ? ' stroke-dasharray="3 2"' : "";
      existingSvg += `
        <rect x="${item.x.toFixed(1)}" y="${item.y1.toFixed(1)}" width="${item.w.toFixed(1)}" height="${item.h.toFixed(1)}" rx="${cardRx}" fill="${p.ghostBg}"/>
        ${hatchRect}
        <rect x="${item.x.toFixed(1)}" y="${item.y1.toFixed(1)}" width="${item.w.toFixed(1)}" height="${item.h.toFixed(1)}" rx="${cardRx}" fill="none" stroke="${p.ghostBorder}" stroke-width="1.2"${dashAttr}/>
        ${renderDayCardLabel({
          x: item.x,
          y1: item.y1,
          w: item.w,
          h: item.h,
          title: item.ev.title,
          timeText: exTime,
          twoLineSub: item.isSplit ? `Existing · ${exTime}` : exTime,
          dotColor: p.text3,
          titleColor: p.text2,
          subColor: p.text3,
          titleWeight: 600,
        })}
      `;
    }

    let nowLine = "";
    const nowHr = getElapsedHoursOnDay(now, startOfLocalDay(zoomDayDate));
    if (zoom.dayKey === todayKey && nowHr >= winStart && nowHr <= winEnd) {
      const yNow = yAtHr(nowHr);
      const nowLbl = `NOW ${formatCompactTime(now)}`;
      nowLine = `
        <line x1="56" y1="${yNow.toFixed(1)}" x2="${W - 4}" y2="${yNow.toFixed(1)}" stroke="${p.coral}" stroke-width="1.5"/>
        <circle cx="56" cy="${yNow.toFixed(1)}" r="3.5" fill="${p.coral}"/>
        <rect x="${W - 76}" y="${(yNow - 9).toFixed(1)}" width="72" height="18" rx="9" fill="${p.coral}"/>
        <text x="${W - 40}" y="${(yNow + 3.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700">${escapeXml(nowLbl)}</text>
      `;
    }

    const dScale = 0.88 + 0.12 * zoomT;
    const pivotX = targetCardX + targetCardW / 2;
    const pivotY = targetCardY + targetCardH / 2;
    dayLayerSvg = `<g opacity="${dayOpacity.toFixed(3)}" transform="translate(${pivotX.toFixed(1)}, ${pivotY.toFixed(1)}) scale(${dScale.toFixed(3)}) translate(${(-pivotX).toFixed(1)}, ${(-pivotY).toFixed(1)})">${lines}${existingSvg}${nowLine}</g>`;
  }

  // Hero Element: Date pill -> exact Day Timeline event card (including hatch & exact label layout!)
  const hx = pillX + (targetCardX - pillX) * zoomT;
  const hy = pillY + (targetCardY - pillY) * zoomT;
  const hw = pillW + (targetCardW - pillW) * zoomT;
  const hh = pillH + (targetCardH - pillH) * zoomT;
  const hrx = 7 + (dayCardRadius(targetCardH) - 7) * zoomT;

  let heroHatch = "";
  if (newCardOverlaps.length > 0 && hatchOpacity > 0.01) {
    clipDefs += `<clipPath id="md-clip-new"><rect x="${hx.toFixed(1)}" y="${hy.toFixed(1)}" width="${hw.toFixed(1)}" height="${hh.toFixed(1)}" rx="${hrx.toFixed(1)}"/></clipPath>`;
    const yScale = targetCardH > 0 ? hh / targetCardH : 1;
    heroHatch = newCardOverlaps
      .map((ov) => {
        const mappedTop = hy + (ov.top - targetCardY) * yScale;
        const mappedH = Math.max(0, (ov.bot - ov.top) * yScale);
        return `<rect x="${hx.toFixed(1)}" y="${mappedTop.toFixed(1)}" width="${hw.toFixed(1)}" height="${mappedH.toFixed(1)}" fill="url(#cf-hatch)" fill-opacity="${hatchOpacity.toFixed(2)}" clip-path="url(#md-clip-new)"/>`;
      })
      .join("");
  }

  const heroFill = lerpColor(monthBaseAccent, dayAccentSoft, clamp01(zoomT * 1.35));
  const heroStroke = lerpColor(monthBaseAccent, dayAccentBorder, clamp01(zoomT * 1.35));
  const pillLblOp = clamp01((0.42 - zoomT) / 0.25);
  const dayLblOp = hw >= 130 ? clamp01((zoomT - 0.45) / 0.28) : 0;

  let heroSvg = `
    <rect x="${hx.toFixed(1)}" y="${hy.toFixed(1)}" width="${hw.toFixed(1)}" height="${hh.toFixed(1)}" rx="${hrx.toFixed(1)}" fill="${heroFill}"/>
    ${heroHatch}
    <rect x="${hx.toFixed(1)}" y="${hy.toFixed(1)}" width="${hw.toFixed(1)}" height="${hh.toFixed(1)}" rx="${hrx.toFixed(1)}" fill="none" stroke="${heroStroke}" stroke-width="${(0.8 + 0.7 * zoomT).toFixed(1)}"/>
  `;
  if (pillLblOp > 0.01) {
    heroSvg += `<text x="${(hx + hw / 2).toFixed(1)}" y="${(hy + hh / 2 + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" fill-opacity="${pillLblOp.toFixed(3)}" font-size="12" font-weight="700">${monthDate.getDate()}</text>`;
  }
  if (dayLblOp > 0.01) {
    const newTime = `${formatCompactTime(input.startDate)}–${formatCompactTime(input.endDate)}`;
    const durLabel = formatDurationLabel(input.startDate, input.endDate, false);
    const newTimeCompact = hw >= 360 ? `${newTime} · ${durLabel}` : newTime;
    const newTwoLineSub = zoom.daySideConflict ? `${newTime} · New` : `${newTime} · ${durLabel}`;
    heroSvg += `<g opacity="${dayLblOp.toFixed(3)}">${renderDayCardLabel({
      x: hx,
      y1: hy,
      w: hw,
      h: hh,
      title: input.title,
      timeText: newTimeCompact,
      twoLineSub: newTwoLineSub,
      dotColor: dayAccent,
      titleColor: p.text,
      subColor: dayAccent,
      titleWeight: 650,
      timeWeight: 600,
    })}</g>`;
  }

  // Footer stays steady at y = H - 32 across Month <-> Day!
  const scheduleStatus = input.scheduleStatus ?? "ready";
  const footer =
    zoomT >= 0.5
      ? buildDayFooter(scheduleStatus, zoom.daySideConflict, conflicts.nextFreeStart, dayEventCount, p, accent, W, H)
      : buildMonthFooter(false, scheduleStatus, zoom.daySideConflict, conflicts.nextFreeStart, p, accent, W, H);

  const defs = `<defs><pattern id="cf-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="${p.amber}" stroke-width="2" stroke-opacity="0.22"/></pattern>${clipDefs}</defs>`;
  const clipped = `<g clip-path="url(#md-chart-clip)">${monthLayerSvg}${dayLayerSvg}${heroSvg}</g>`;

  return svgWrap(W, H, p, defs + top + clipped + footer);
}

/**
 * Smooth Target Month <-> 12-Month Horizon morph (shared 560x326 canvas).
 * Slides the 12-month horizon strip in/out at top while gliding the calendar grid
 * (including cross-month transitions) and summary panel between Month and Far-Out geometry.
 */
function renderMonthFarMorphSvg(
  input: VizInput,
  p: Palette,
  now: Date,
  dayEventCount: number,
  conflicts: ConflictAnalysis,
  morph: MonthFarMorphTransition,
): string {
  const W = 560;
  const H = 326;
  const farT = clamp01(morph.farT);
  const slideT = clamp01(morph.slideT);

  const hasConflict = !input.isAllDay && conflicts.overlappingTimed.length > 0;
  const monthAccent = hasConflict ? p.amber : p.indigo;
  const farAccent = hasConflict ? p.amber : p.blue;
  const accent = lerpColor(monthAccent, farAccent, farT);
  const accentSoft = lerpColor(hasConflict ? p.amberSoft : p.indigoSoft, hasConflict ? p.amberSoft : p.blueSoft, farT);
  const accentBorder = lerpColor(
    hasConflict ? p.amberBorder : p.indigoBorder,
    hasConflict ? p.amberBorder : p.blueBorder,
    farT,
  );

  const badge = hasConflict
    ? conflicts.overlappingTimed.length === 1
      ? `${conflicts.overlappingTimed[0].overlapMinutes}m Overlap`
      : `${conflicts.overlappingTimed.length} Overlaps`
    : formatRelativeBadge(input.startDate, input.endDate, input.isAllDay, now);

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    badge,
    accent,
    accentSoft,
    accentBorder,
  );

  // 12-month horizon strip sliding down from top divider (supports >12m off-scale targets too!)
  const stripOpacity = clamp01(farT * 1.45);
  let strip = "";
  if (stripOpacity > 0.01) {
    const sy = 50 + 12 * easeOutCubic(farT);
    strip = `<g opacity="${stripOpacity.toFixed(3)}">${renderHorizonStripSvg({
      now,
      targetYear: input.startDate.getFullYear(),
      targetMonth: input.startDate.getMonth(),
      accent,
      accentSoft,
      p,
      W,
      sy,
    })}</g>`;
  }

  // Interpolated Month grid (handles both same-month pill glide AND cross-month grid crossfade/slide, P2 #14)
  const year = input.startDate.getFullYear();
  const month = input.startDate.getMonth();
  const targetDay = input.startDate.getDate();
  const targetKey = formatLocalDateOnly(input.startDate);
  const fromDate = parseDateInput(morph.fromDayKey, true);
  const isCrossMonth = morph.fromDayKey.slice(0, 7) !== targetKey.slice(0, 7);
  const crossDir = isCrossMonth ? (targetKey > morph.fromDayKey ? 1 : -1) : 0;

  const calX = 4;
  const calY = 64 + (108 - 64) * farT;
  const calW = 342 + (328 - 342) * farT;
  const headerOffset = 42 + (36 - 42) * farT;
  const cellW = calW / 7;
  const pillW = 30 - 2 * farT;
  const pillH = 22 - 2 * farT;

  const buildMorphMonthGrid = (gYear: number, gMonth: number, highlightDay: number, glideFromKey?: string): string => {
    const cells = getMonthCells(gYear, gMonth);
    const rows = cells.length / 7;
    const mCellH = rows > 5 ? 29 : 34;
    const fCellH = rows > 5 ? 23 : 27;
    const cellH = mCellH + (fCellH - mCellH) * farT;
    const cellPosAt = (idx: number) => ({
      cx: calX + (idx % 7) * cellW + cellW / 2,
      cy: calY + headerOffset + Math.floor(idx / 7) * cellH + cellH / 2,
    });

    const toIdx = cells.findIndex((c) => c.inMonth && c.day === highlightDay);
    const fromIdx = glideFromKey ? cells.findIndex((c) => c.dateKey === glideFromKey) : -1;
    const hasPillGlide = toIdx >= 0 && fromIdx >= 0 && toIdx !== fromIdx;

    let out = `<text x="${calX}" y="${(calY + 14 - 2 * farT).toFixed(1)}" fill="${p.text}" font-size="${(13 - 0.5 * farT).toFixed(1)}" font-weight="650">${MONTH_NAMES[gMonth]} ${gYear}</text>`;
    ["S", "M", "T", "W", "T", "F", "S"].forEach((d, i) => {
      out += `<text x="${(calX + i * cellW + cellW / 2).toFixed(1)}" y="${(calY + 34 - 6 * farT).toFixed(1)}" text-anchor="middle" fill="${p.text3}" font-size="${(10 - 0.5 * farT).toFixed(1)}" font-weight="600">${d}</text>`;
    });

    cells.forEach((c, idx) => {
      const { cx, cy } = cellPosAt(idx);
      const isTarget = c.inMonth && c.day === highlightDay;
      if (isTarget && !hasPillGlide) {
        out += `<rect x="${(cx - pillW / 2).toFixed(1)}" y="${(cy - pillH / 2).toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="7" fill="${accent}"/>`;
        out += `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="11.5" font-weight="700">${c.day}</text>`;
      } else {
        out += `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="${c.inMonth ? p.text2 : p.text3}" fill-opacity="${c.inMonth ? 1 : 0.28}" font-size="11.2">${c.day}</text>`;
      }
    });

    if (hasPillGlide) {
      const fPos = cellPosAt(fromIdx);
      const tPos = cellPosAt(toIdx);
      const px = fPos.cx + (tPos.cx - fPos.cx) * slideT;
      const py = fPos.cy + (tPos.cy - fPos.cy) * slideT;
      out += `<rect x="${(px - pillW / 2).toFixed(1)}" y="${(py - pillH / 2).toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="7" fill="${accent}"/>`;
      out += `<text x="${px.toFixed(1)}" y="${(py + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="11.5" font-weight="700">${slideT < 0.45 ? cells[fromIdx].day : highlightDay}</text>`;
    }
    return out;
  };

  let grid = "";
  if (isCrossMonth && slideT < 0.999) {
    const outOp = clamp01(1 - slideT * 1.4);
    const inOp = clamp01((slideT - 0.15) / 0.85);
    const outDx = -crossDir * 24 * slideT;
    const inDx = crossDir * 24 * (1 - slideT);
    if (outOp > 0.01) {
      grid += `<g opacity="${outOp.toFixed(3)}" transform="translate(${outDx.toFixed(1)}, 0)">${buildMorphMonthGrid(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate())}</g>`;
    }
    if (inOp > 0.01) {
      grid += `<g opacity="${inOp.toFixed(3)}" transform="translate(${inDx.toFixed(1)}, 0)">${buildMorphMonthGrid(year, month, targetDay)}</g>`;
    }
  } else {
    grid = buildMorphMonthGrid(year, month, targetDay, morph.fromDayKey);
  }

  // Right card morphing smoothly between Month (362, 68, 212) and Far (348, 110, 170)
  const rx = 362 + (348 - 362) * farT;
  const rw = W - rx - 4;
  const ry = 68 + (110 - 68) * farT;
  const rh = 212 + (170 - 212) * farT;
  const monthCardOp = clamp01(1 - farT * 2.2);
  const farCardOp = clamp01((farT - 0.35) / 0.55);
  const deltaDays = diffCalendarDays(now, input.startDate);
  const distText = formatMonthDistanceText(deltaDays);
  const timeText = input.isAllDay
    ? "All-day event"
    : `${formatShortTime(input.startDate)} – ${formatShortTime(input.endDate)}`;
  const yrHeader = year !== now.getFullYear() ? "YEAR CHECK" : "FAR HORIZON";

  const rightCard = `
    <rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="12" fill="${p.surface}" stroke="${p.border}"/>
    ${
      monthCardOp > 0.01
        ? `<g opacity="${monthCardOp.toFixed(3)}">
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 24).toFixed(1)}" fill="${p.text3}" font-size="10" font-weight="600" letter-spacing="0.5">TARGET DATE</text>
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 48).toFixed(1)}" fill="${p.text}" font-size="17.5" font-weight="700">${DOW_SHORT[input.startDate.getDay()]}, ${MONTH_SHORT[month]} ${targetDay}</text>
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 66).toFixed(1)}" fill="${accent}" font-size="11.5" font-weight="600">${escapeXml(timeText)}</text>
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 124).toFixed(1)}" fill="${p.text2}" font-size="11.5">${escapeXml(distText)}</text>
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 188).toFixed(1)}" fill="${p.text2}" font-size="10.5">${escapeXml(dayEventCount > 0 ? `${dayEventCount} other events that day` : `Calendar: ${truncateVisual(input.calendarTitle || "Default", 16)}`)}</text>
          </g>`
        : ""
    }
    ${
      farCardOp > 0.01
        ? `<g opacity="${farCardOp.toFixed(3)}">
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 22).toFixed(1)}" fill="${p.text3}" font-size="9.5" font-weight="650" letter-spacing="0.5">${yrHeader}</text>
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 52).toFixed(1)}" fill="${accent}" font-size="26" font-weight="750" letter-spacing="-0.8">${year}</text>
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 74).toFixed(1)}" fill="${p.text}" font-size="12" font-weight="600">${DOW_SHORT[input.startDate.getDay()]}, ${MONTH_SHORT[month]} ${targetDay}</text>
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 93).toFixed(1)}" fill="${p.text2}" font-size="11">${deltaDays >= 0 ? `${deltaDays} days from today` : `${Math.abs(deltaDays)} days ago`}</text>
            <text x="${(rx + 14).toFixed(1)}" y="${(ry + 150).toFixed(1)}" fill="${p.text2}" font-size="10.5" font-weight="550">${escapeXml(timeText)}</text>
          </g>`
        : ""
    }
  `;

  const scheduleStatus = input.scheduleStatus ?? "ready";
  const footer = buildMonthFooter(
    input.isAllDay,
    scheduleStatus,
    hasConflict,
    conflicts.nextFreeStart,
    p,
    accent,
    W,
    H,
  );

  return svgWrap(W, H, p, top + strip + grid + rightCard + footer);
}

function renderAmbiguousSvg(input: VizInput, p: Palette, now: Date, conflicts: ConflictAnalysis): string {
  const W = 560;
  const H = 282;
  const chosenDay = startOfLocalDay(input.startDate);
  const chosenKey = formatLocalDateOnly(chosenDay);
  const todayKey = formatLocalDateOnly(now);
  const altKeys = new Set(input.alternateDates ?? []);
  const hasConflict = !input.isAllDay && conflicts.overlappingTimed.length > 0;
  const primary = conflicts.overlappingTimed[0];

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    hasConflict ? `${primary.overlapMinutes}m Overlap · Alt Date` : "⌥← / ⌥→ Alt Date",
    hasConflict ? p.amber : p.purple,
    hasConflict ? p.amberSoft : p.purpleSoft,
    hasConflict ? p.amberBorder : p.purpleBorder,
  );

  // Build 3-week strip guaranteed to include chosenDay inside the 21 visible cells (P2 #16).
  const altDates: Date[] = [];
  for (const k of altKeys) {
    altDates.push(startOfLocalDay(parseDateInput(k, true)));
  }
  const withToday = [startOfLocalDay(now), chosenDay, ...altDates];
  const earliestAll = new Date(Math.min(...withToday.map((d) => d.getTime())));
  let stripStart = addDays(earliestAll, -earliestAll.getDay());
  let chosenOffset = diffCalendarDays(stripStart, chosenDay);
  if (chosenOffset < 0 || chosenOffset > 20) {
    const withoutToday = [chosenDay, ...altDates];
    const earliestChoices = new Date(Math.min(...withoutToday.map((d) => d.getTime())));
    stripStart = addDays(earliestChoices, -earliestChoices.getDay());
    chosenOffset = diffCalendarDays(stripStart, chosenDay);
  }
  if (chosenOffset < 0 || chosenOffset > 20) {
    // Center the 3-week window on chosenDay's week so chosenDay is always visible in row 1.
    stripStart = addDays(addDays(chosenDay, -chosenDay.getDay()), -7);
  }

  const pad = 4;
  const w = W - pad * 2;
  const cw = w / 7;
  const ch = 46;
  const y0 = 66;
  const targetDow = input.startDate.getDay();

  let grid = "";
  DOW_UPPER.forEach((d, i) => {
    grid += `<text x="${pad + i * cw + cw / 2}" y="${y0 + 12}" text-anchor="middle" fill="${i === targetDow ? p.purple : p.text3}" font-size="9.5" font-weight="650">${d}</text>`;
  });

  for (let i = 0; i < 21; i++) {
    const dt = addDays(stripStart, i);
    const key = formatLocalDateOnly(dt);
    const col = i % 7;
    const row = Math.floor(i / 7);
    const x = pad + col * cw + 3;
    const y = y0 + 22 + row * ch;

    const isChosen = key === chosenKey;
    const isAlt = altKeys.has(key);
    const isToday = key === todayKey;

    let fill = p.surface;
    let brd = p.border;
    let dash = "";
    if (isChosen) {
      fill = hasConflict ? p.amber : p.purple;
      brd = hasConflict ? p.amber : p.purple;
    } else if (isAlt) {
      fill = p.purpleSoft;
      brd = p.purpleBorder;
      dash = 'stroke-dasharray="3 2.5"';
    } else if (isToday) {
      fill = p.todayBg;
      brd = p.todayRing;
    }

    grid += `<rect x="${x}" y="${y}" width="${cw - 6}" height="${ch - 6}" rx="9" fill="${fill}" fill-opacity="${isAlt ? 0.45 : 1}" stroke="${brd}" ${dash}/>`;
    grid += `<text x="${x + (cw - 6) / 2}" y="${y + 18}" text-anchor="middle" fill="${isChosen ? "#ffffff" : isToday ? p.coral : p.text}" font-size="13" font-weight="${isChosen || isToday ? 700 : 550}">${dt.getDate()}</text>`;

    if (isChosen) {
      const sub = input.isAllDay ? "ALL DAY" : formatCompactTime(input.startDate);
      grid += `<text x="${x + (cw - 6) / 2}" y="${y + 30}" text-anchor="middle" fill="rgba(255,255,255,0.92)" font-size="8" font-weight="700">${sub}</text>`;
    } else if (isAlt) {
      const altHint = key < chosenKey ? "⌥← Alt" : "⌥→ Alt";
      grid += `<text x="${x + (cw - 6) / 2}" y="${y + 30}" text-anchor="middle" fill="${p.purple}" font-size="8" font-weight="650">${altHint}</text>`;
    } else if (isToday) {
      grid += `<text x="${x + (cw - 6) / 2}" y="${y + 30}" text-anchor="middle" fill="${p.coral}" font-size="8" font-weight="700">TODAY</text>`;
    }
  }

  const hintText = hasConflict
    ? `Overlaps ${truncateVisual(primary.event.title, 20)} · ⌥←/⌥→ switch date · ↵ Day View · ⌘↵ Save`
    : input.isAllDay
      ? "Multiple plausible dates — press ⌥← or ⌥→ to switch date · ↵ Save"
      : "Multiple plausible dates — press ⌥← or ⌥→ to switch date · ↵ Day View · ⌘↵ Save";
  const hint = `
    <rect x="4" y="${H - 30}" width="${W - 8}" height="24" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="${H - 18}" r="3.5" fill="${hasConflict ? p.amber : p.purple}"/>
    <text x="29" y="${H - 14}" fill="${p.text2}" font-size="10.5">${escapeXml(hintText)}</text>
  `;

  return svgWrap(W, H, p, top + grid + hint);
}

export function renderEventVisualization(input: VizInput): VizResult {
  const now = input.now ?? new Date();
  const p = getPalette(input.appearance);
  const conflicts = detectConflicts(input.startDate, input.endDate, input.isAllDay, input.existingEvents);
  const dayEventCount = countEventsOnDay(formatLocalDateOnly(input.startDate), input.existingEvents);

  const deltaDays = diffCalendarDays(now, input.startDate);
  const occEndDay = getDraftOccupiedEndDay(input.startDate, input.endDate, input.isAllDay);
  const spanDays = Math.max(1, diffCalendarDays(input.startDate, occEndDay) + 1);
  const sameMonth =
    input.startDate.getFullYear() === occEndDay.getFullYear() && input.startDate.getMonth() === occEndDay.getMonth();
  const crossesMidnightTimed =
    !input.isAllDay && formatLocalDateOnly(input.startDate) !== formatLocalDateOnly(occEndDay);
  const hasAlternates = Boolean(input.alternateDates && input.alternateDates.length > 0);

  const isNearTerm = deltaDays >= -2 && deltaDays <= 6;
  const isFar = deltaDays > 90 || input.startDate.getFullYear() > now.getFullYear() + (now.getMonth() >= 10 ? 1 : 0);

  let kind: VizKind;
  let label: string;
  let svg: string;

  if (input.forceDayView && !input.isAllDay) {
    kind = conflicts.overlappingTimed.length > 0 ? "conflict" : "same-day";
    label = conflicts.overlappingTimed.length > 0 ? "Conflict Warning" : "Day Timeline";
    svg = input.monthDayZoom
      ? renderMonthDayZoomSvg(input, p, now, dayEventCount, conflicts, input.monthDayZoom)
      : renderDayTimelineSvg(input, p, now, conflicts, dayEventCount);
  } else if (input.preferMonthView && !(input.isAllDay && spanDays > 1)) {
    // Once ratcheted into Month/Far, never silently drop back into overnight/ambiguous/week (P2 #3).
    if (isFar) {
      kind = "far";
      label = "12-Month Horizon";
      svg = input.monthFarMorph
        ? renderMonthFarMorphSvg(input, p, now, dayEventCount, conflicts, input.monthFarMorph)
        : input.monthDayZoom
          ? renderMonthDayZoomSvg(input, p, now, dayEventCount, conflicts, input.monthDayZoom)
          : renderFarOutSvg(input, p, now, conflicts);
    } else {
      kind = "month";
      label = "Target Month";
      svg = input.weekMonthMorph
        ? renderWeekMonthMorphSvg(input, p, now, dayEventCount, conflicts, input.weekMonthMorph)
        : input.monthDayZoom
          ? renderMonthDayZoomSvg(input, p, now, dayEventCount, conflicts, input.monthDayZoom)
          : input.monthFarMorph
            ? renderMonthFarMorphSvg(input, p, now, dayEventCount, conflicts, input.monthFarMorph)
            : renderMonthSvg(input, p, now, dayEventCount, conflicts);
    }
  } else if (input.sourceTimezone && !input.isAllDay) {
    kind = "timezone";
    label = "Timezone Conversion";
    svg = renderTimezoneSvg(input, p);
  } else if (crossesMidnightTimed && spanDays <= 2) {
    // Overnight events keep their two-day layout even when conflicting with next-day blockers (P1 #5).
    kind = "overnight";
    label = conflicts.overlappingTimed.length > 0 ? "Overnight Conflict" : "Overnight Timeline";
    svg = renderOvernightSvg(input, p, conflicts);
  } else if (spanDays > 1 && !sameMonth) {
    kind = "cross-month";
    label = "Cross-Month Range";
    svg = renderCrossMonthSvg(input, p, now, conflicts);
  } else if (spanDays > 1 && sameMonth) {
    kind = "multi-day";
    label = "Multi-Day Span";
    svg = renderMultiDaySvg(input, p, conflicts);
  } else if (hasAlternates && deltaDays >= 0 && deltaDays <= 21) {
    // Keep ambiguous events in Date Disambiguation even after conflicts arrive so Enter stays stable (P1 #2).
    kind = "ambiguous";
    label = "Date Disambiguation";
    svg = renderAmbiguousSvg(input, p, now, conflicts);
  } else if (!input.isAllDay && conflicts.overlappingTimed.length > 0 && isNearTerm) {
    kind = "conflict";
    label = "Conflict Warning";
    svg = input.monthDayZoom
      ? renderMonthDayZoomSvg(input, p, now, dayEventCount, conflicts, input.monthDayZoom)
      : input.weekDayZoom
        ? renderWeekDayZoomSvg(input, p, now, conflicts, dayEventCount, input.weekDayZoom)
        : renderDayTimelineSvg(input, p, now, conflicts, dayEventCount);
  } else if (deltaDays === 0 && !input.isAllDay) {
    kind = "same-day";
    label = "Today Timeline";
    svg = input.monthDayZoom
      ? renderMonthDayZoomSvg(input, p, now, dayEventCount, conflicts, input.monthDayZoom)
      : input.weekDayZoom
        ? renderWeekDayZoomSvg(input, p, now, conflicts, dayEventCount, input.weekDayZoom)
        : renderDayTimelineSvg(input, p, now, conflicts, dayEventCount);
  } else if (isNearTerm && !input.isAllDay) {
    kind = "week-timed";
    label = "7-Day Week View";
    svg = input.weekMonthMorph
      ? renderWeekMonthMorphSvg(input, p, now, dayEventCount, conflicts, input.weekMonthMorph)
      : input.weekDayZoom
        ? renderWeekDayZoomSvg(input, p, now, conflicts, dayEventCount, input.weekDayZoom)
        : renderWeekTimedSvg(input, p, now);
  } else if (isNearTerm && input.isAllDay) {
    kind = "week-allday";
    label = "7-Day Strip";
    svg = input.weekMonthMorph
      ? renderWeekMonthMorphSvg(input, p, now, dayEventCount, conflicts, input.weekMonthMorph)
      : renderWeekAllDaySvg(input, p, now);
  } else if (isFar) {
    kind = "far";
    label = "12-Month Horizon";
    svg = input.monthFarMorph
      ? renderMonthFarMorphSvg(input, p, now, dayEventCount, conflicts, input.monthFarMorph)
      : input.monthDayZoom
        ? renderMonthDayZoomSvg(input, p, now, dayEventCount, conflicts, input.monthDayZoom)
        : renderFarOutSvg(input, p, now, conflicts);
  } else {
    kind = "month";
    label = "Target Month";
    svg = input.weekMonthMorph
      ? renderWeekMonthMorphSvg(input, p, now, dayEventCount, conflicts, input.weekMonthMorph)
      : input.monthDayZoom
        ? renderMonthDayZoomSvg(input, p, now, dayEventCount, conflicts, input.monthDayZoom)
        : input.monthFarMorph
          ? renderMonthFarMorphSvg(input, p, now, dayEventCount, conflicts, input.monthFarMorph)
          : renderMonthSvg(input, p, now, dayEventCount, conflicts);
  }

  const dataUri = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
  return { kind, label, svg, dataUri, conflicts, dayEventCount };
}

export interface ParsingVizInput {
  prompt: string;
  modelLabel: string;
  appearance: "dark" | "light";
  elapsedMs: number;
  now?: Date;
  mode?: "parse" | "reparse" | "selection";
}

export interface ParsingVizResult {
  svg: string;
  dataUri: string;
  stageLabel: string;
  stageDetail: string;
}

/**
 * Calm, abstract 560x326 loading visual displayed while the LLM parses a prompt.
 * Shares the same top header bar as confirmation views, with three softly breathing
 * floating time-bands in open space (no calendar grid, dates, or hour clutter).
 */
export function renderParsingVisualization(input: ParsingVizInput): ParsingVizResult {
  const W = 560;
  const H = 326;
  const p = getPalette(input.appearance);
  const elapsed = Number.isFinite(input.elapsedMs) ? Math.max(0, input.elapsedMs) : 0;
  const tSec = elapsed / 1000;
  const trimmedPrompt = stripXmlControlChars(input.prompt).replace(/\s+/g, " ").trim();
  const mode = input.mode ?? "parse";

  const stageLabel =
    mode === "selection" && !trimmedPrompt ? "Reading selection…" : mode === "reparse" ? "Reparsing…" : "Parsing…";
  const stageDetail =
    mode === "selection" && !trimmedPrompt ? "Reading selected text" : `Parsing with ${input.modelLabel}`;

  const accent = mode === "reparse" ? p.indigo : p.blue;
  const accentSoft = mode === "reparse" ? p.indigoSoft : p.blueSoft;
  const accentBorder = mode === "reparse" ? p.indigoBorder : p.blueBorder;

  const titleText =
    trimmedPrompt ||
    (mode === "selection" ? "Reading selected text…" : mode === "reparse" ? "Reparsing event…" : "Parsing event…");

  const top = svgTopBar(W, p, titleText, input.modelLabel, stageLabel, accent, accentSoft, accentBorder);

  const period = 3.6;
  const omega = (Math.PI * 2) / period;
  const centerX = W / 2;

  const primaryWave = Math.sin(tSec * omega + (Math.PI * 2) / 3);
  const auraCx = centerX + primaryWave * 26;
  const auraCy = 186;
  const auraOp = (0.6 + 0.4 * (0.5 + 0.5 * primaryWave)).toFixed(2);
  const auraColor =
    mode === "reparse"
      ? input.appearance === "light"
        ? "rgba(99, 102, 241, 0.09)"
        : "rgba(129, 140, 248, 0.14)"
      : input.appearance === "light"
        ? "rgba(37, 99, 235, 0.08)"
        : "rgba(96, 165, 250, 0.13)";

  const bands = [
    { y: 146, h: 12, baseW: 148, offsetX: -22, drift: 16, breathW: 14, phase: 0, primary: false },
    { y: 180, h: 14, baseW: 192, offsetX: 0, drift: 22, breathW: 18, phase: (Math.PI * 2) / 3, primary: true },
    { y: 216, h: 12, baseW: 132, offsetX: 24, drift: 14, breathW: 12, phase: (Math.PI * 4) / 3, primary: false },
  ];

  let bandsSvg = "";
  for (const b of bands) {
    const s = Math.sin(tSec * omega + b.phase);
    const c = Math.cos(tSec * omega + b.phase);
    const w = b.baseW + c * b.breathW;
    const x = centerX + b.offsetX - w / 2 + s * b.drift;
    const rx = b.h / 2;
    const fill = b.primary ? accentSoft : p.ghostBg;
    const stroke = b.primary ? accentBorder : p.ghostBorder;
    const op = (b.primary ? 0.72 + 0.24 * (0.5 + 0.5 * s) : 0.42 + 0.34 * (0.5 + 0.5 * s)).toFixed(2);

    bandsSvg += `<rect x="${x.toFixed(1)}" y="${b.y}" width="${w.toFixed(1)}" height="${b.h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${b.primary ? "1.1" : "1"}" opacity="${op}"/>`;
    if (b.primary) {
      const dotOp = (0.75 + 0.25 * (0.5 + 0.5 * s)).toFixed(2);
      bandsSvg += `<circle cx="${(x + 11).toFixed(1)}" cy="${(b.y + b.h / 2).toFixed(1)}" r="2.8" fill="${accent}" opacity="${dotOp}"/>`;
    }
  }

  const svg = svgWrap(
    W,
    H,
    p,
    `
    <defs>
      <radialGradient id="parse-aura" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${auraColor}" stop-opacity="1"/>
        <stop offset="100%" stop-color="${auraColor}" stop-opacity="0"/>
      </radialGradient>
    </defs>

    ${top}
    <ellipse cx="${auraCx.toFixed(1)}" cy="${auraCy}" rx="156" ry="68" fill="url(#parse-aura)" opacity="${auraOp}"/>
    ${bandsSvg}
    `,
  );

  const dataUri = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
  return { svg, dataUri, stageLabel, stageDetail };
}

export interface SavedConfirmationVizInput {
  title: string;
  startDate: Date;
  endDate: Date;
  isAllDay: boolean;
  calendarTitle: string;
  calendarSource?: string;
  calendarColor?: string;
  location?: string;
  alertLabel?: string;
  appearance: "dark" | "light";
  now?: Date;
  /** 0..1 entry animation progress (defaults to 1 = settled final frame) */
  progress?: number;
}

export interface SavedConfirmationVizResult {
  svg: string;
  dataUri: string;
}

function sanitizeSvgHexColor(raw: string | undefined, fallback: string): string {
  if (raw && /^#[0-9a-fA-F]{3,8}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

/**
 * Refined 560x326 post-save confirmation card displayed after an event is written to Calendar.
 * Features an animated emerald check emblem, calendar attribution pill, mini tear-off date tile,
 * and crisp schedule summary with no visual clutter.
 */
export function renderSavedConfirmationVisualization(input: SavedConfirmationVizInput): SavedConfirmationVizResult {
  const W = 560;
  const H = 326;
  const p = getPalette(input.appearance);
  const now = input.now ?? new Date();
  const progress = clamp01(input.progress ?? 1);

  const ringT = easeOutCubic(clamp01(progress / 0.58));
  const checkT = easeOutCubic(clamp01((progress - 0.1) / 0.58));
  const cardT = easeOutCubic(clamp01((progress - 0.16) / 0.62));
  const hintT = easeOutCubic(clamp01((progress - 0.45) / 0.55));

  const titleClean = truncateVisual(
    stripXmlControlChars(input.title).replace(/\s+/g, " ").trim() || "Untitled Event",
    40,
  );
  const calTitleClean = stripXmlControlChars(input.calendarTitle).replace(/\s+/g, " ").trim() || "Calendar";
  const calSourceClean = stripXmlControlChars(input.calendarSource ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const calLabelRaw =
    calSourceClean && calSourceClean.toLowerCase() !== calTitleClean.toLowerCase()
      ? `Added to ${calTitleClean} · ${calSourceClean}`
      : `Added to ${calTitleClean}`;
  const calLabel = truncateVisual(calLabelRaw, 44);
  const calDotColor = sanitizeSvgHexColor(input.calendarColor, p.emerald);

  // Build date tile strings
  const occEndDay = getDraftOccupiedEndDay(input.startDate, input.endDate, input.isAllDay);
  const startDayKey = formatLocalDateOnly(input.startDate);
  const endDayKey = formatLocalDateOnly(occEndDay);
  const isMultiDay = startDayKey !== endDayKey;
  const sameMonth =
    input.startDate.getFullYear() === occEndDay.getFullYear() && input.startDate.getMonth() === occEndDay.getMonth();

  const tileMonth = MONTH_SHORT[input.startDate.getMonth()].toUpperCase();
  const tileDayText = !isMultiDay
    ? String(input.startDate.getDate())
    : sameMonth
      ? `${input.startDate.getDate()}–${occEndDay.getDate()}`
      : `${input.startDate.getDate()}`;
  const tileDayFontSize = tileDayText.length >= 4 ? 14 : tileDayText.length === 3 ? 16 : 21;
  const tileSubText = !isMultiDay
    ? DOW_UPPER[input.startDate.getDay()]
    : sameMonth
      ? `${DOW_UPPER[input.startDate.getDay()]}–${DOW_UPPER[occEndDay.getDay()]}`
      : `→ ${MONTH_SHORT[occEndDay.getMonth()].toUpperCase()} ${occEndDay.getDate()}`;

  // Build primary schedule line & duration tag
  const startDateShort = `${DOW_SHORT[input.startDate.getDay()]}, ${MONTH_SHORT[input.startDate.getMonth()]} ${input.startDate.getDate()}`;
  const endDateShort = `${DOW_SHORT[occEndDay.getDay()]}, ${MONTH_SHORT[occEndDay.getMonth()]} ${occEndDay.getDate()}`;
  let whenPrimary: string;
  if (input.isAllDay) {
    whenPrimary = isMultiDay ? `${startDateShort} – ${endDateShort}` : `${startDateShort} · All-day`;
  } else if (isMultiDay) {
    whenPrimary = `${startDateShort}, ${formatShortTime(input.startDate)} → ${endDateShort}, ${formatShortTime(input.endDate)}`;
  } else {
    whenPrimary = `${startDateShort} · ${formatShortTime(input.startDate)} – ${formatShortTime(input.endDate)}`;
  }
  const durationBadge = formatDurationLabel(input.startDate, input.endDate, input.isAllDay);
  const relBadge = formatRelativeBadge(input.startDate, input.endDate, input.isAllDay, now);

  const locationClean = stripXmlControlChars(input.location ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const alertClean = stripXmlControlChars(input.alertLabel ?? "")
    .replace(/\s+/g, " ")
    .trim();

  // Secondary & tertiary lines inside the ticket
  const row2Text = locationClean
    ? truncateVisual(locationClean, 38)
    : alertClean && alertClean.toLowerCase() !== "none"
      ? `Reminder · ${alertClean}`
      : `${relBadge} · Synced with macOS Calendar`;

  const metaParts: string[] = [relBadge];
  if (locationClean && alertClean && alertClean.toLowerCase() !== "none") {
    metaParts.push(`Alert ${alertClean}`);
  } else if (!locationClean && alertClean && alertClean.toLowerCase() !== "none") {
    metaParts.push("Synced with macOS Calendar");
  }
  if (input.startDate.getFullYear() !== now.getFullYear()) {
    metaParts.unshift(String(input.startDate.getFullYear()));
  }
  const row3Text = truncateVisual(metaParts.join(" · "), 44);

  // Pill width for calendar attribution
  const pillW = Math.min(380, Math.max(132, Math.round(visualLength(calLabel) * 6.2 + 30)));
  const pillX = (W - pillW) / 2;
  const pillY = 136;

  // Emblem geometry
  const cx = W / 2;
  const cy = 72;
  const auraColor = input.appearance === "light" ? "rgba(5, 150, 105, 0.09)" : "rgba(52, 211, 153, 0.14)";
  const auraOp = (0.35 + 0.65 * ringT).toFixed(2);
  const pulseR = (23 + ringT * 19).toFixed(1);
  const pulseOp = ((1 - ringT) * 0.48).toFixed(2);
  const checkDashOffset = (28 * (1 - checkT)).toFixed(1);
  const checkOp = checkT > 0.02 ? "1" : "0";

  // Ticket geometry
  const cardX = 56;
  const cardY = 176;
  const cardW = W - cardX * 2;
  const cardH = 88;
  const cardDy = ((1 - cardT) * 8).toFixed(1);
  const cardOp = (0.5 + 0.5 * cardT).toFixed(2);

  // Mini tear-off tile inside ticket
  const tileX = cardX + 16;
  const tileY = cardY + 14;
  const tileW = 58;
  const tileH = 60;

  // Right column inside ticket
  const dividerX = tileX + tileW + 16;
  const textX = dividerX + 16;
  const rightEdge = cardX + cardW - 18;
  const maxPrimaryUnits = Math.max(20, Math.floor((rightEdge - textX - visualLength(durationBadge) * 6.5 - 12) / 6.8));
  const whenPrimaryClipped = truncateVisual(whenPrimary, maxPrimaryUnits);

  const hintOp = hintT.toFixed(2);

  const svg = svgWrap(
    W,
    H,
    p,
    `
    <defs>
      <radialGradient id="saved-aura" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${auraColor}" stop-opacity="1"/>
        <stop offset="100%" stop-color="${auraColor}" stop-opacity="0"/>
      </radialGradient>
      <clipPath id="saved-tile-clip">
        <rect x="${tileX}" y="${tileY}" width="${tileW}" height="${tileH}" rx="9"/>
      </clipPath>
    </defs>

    <!-- Soft ambient emerald glow -->
    <ellipse cx="${cx}" cy="${cy + 6}" rx="138" ry="60" fill="url(#saved-aura)" opacity="${auraOp}"/>

    <!-- Expanding settle pulse ring -->
    <circle cx="${cx}" cy="${cy}" r="${pulseR}" fill="none" stroke="${p.emerald}" stroke-width="1.25" opacity="${pulseOp}"/>

    <!-- Core check emblem -->
    <circle cx="${cx}" cy="${cy}" r="23" fill="${p.emeraldSoft}" stroke="${p.emeraldBorder}" stroke-width="1.25"/>
    <path d="M ${cx - 8.8} ${cy + 0.4} L ${cx - 2.6} ${cy + 6.4} L ${cx + 9.4} ${cy - 6.0}" fill="none" stroke="${p.emerald}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="28" stroke-dashoffset="${checkDashOffset}" opacity="${checkOp}"/>

    <!-- Centered event title -->
    <text x="${cx}" y="122" text-anchor="middle" fill="${p.text}" font-size="18" font-weight="700" letter-spacing="-0.02em">${escapeXml(titleClean)}</text>

    <!-- Calendar attribution pill -->
    <rect x="${pillX.toFixed(1)}" y="${pillY}" width="${pillW}" height="22" rx="11" fill="${p.surface}" stroke="${p.border}" stroke-width="0.9"/>
    <circle cx="${(pillX + 12).toFixed(1)}" cy="${pillY + 11}" r="3.2" fill="${calDotColor}"/>
    <text x="${(pillX + 21).toFixed(1)}" y="${pillY + 14.5}" fill="${p.text2}" font-size="10.5" font-weight="550">${escapeXml(calLabel)}</text>

    <!-- Event summary ticket -->
    <g transform="translate(0, ${cardDy})" opacity="${cardOp}">
      <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="12" fill="${p.surface}" stroke="${p.border}" stroke-width="1"/>

      <!-- Mini tear-off date tile -->
      <g clip-path="url(#saved-tile-clip)">
        <rect x="${tileX}" y="${tileY}" width="${tileW}" height="${tileH}" fill="${p.surface2}"/>
        <rect x="${tileX}" y="${tileY}" width="${tileW}" height="18" fill="${p.emeraldSoft}"/>
      </g>
      <rect x="${tileX}" y="${tileY}" width="${tileW}" height="${tileH}" rx="9" fill="none" stroke="${p.border}" stroke-width="0.9"/>
      <text x="${tileX + tileW / 2}" y="${tileY + 12.5}" text-anchor="middle" fill="${p.emerald}" font-size="8.5" font-weight="700" letter-spacing="0.06em">${escapeXml(tileMonth)}</text>
      <text x="${tileX + tileW / 2}" y="${tileY + 39}" text-anchor="middle" fill="${p.text}" font-size="${tileDayFontSize}" font-weight="700" letter-spacing="-0.02em">${escapeXml(tileDayText)}</text>
      <text x="${tileX + tileW / 2}" y="${tileY + 52.5}" text-anchor="middle" fill="${p.text3}" font-size="8" font-weight="600" letter-spacing="0.04em">${escapeXml(truncateVisual(tileSubText, 10))}</text>

      <!-- Hairline vertical divider -->
      <line x1="${dividerX}" y1="${cardY + 16}" x2="${dividerX}" y2="${cardY + cardH - 16}" stroke="${p.border}"/>

      <!-- Right summary details -->
      <text x="${textX}" y="${cardY + 31}" fill="${p.text}" font-size="13" font-weight="650">${escapeXml(whenPrimaryClipped)}</text>
      <text x="${rightEdge}" y="${cardY + 30.5}" text-anchor="end" fill="${p.emerald}" font-size="10.5" font-weight="650">${escapeXml(durationBadge)}</text>
      <text x="${textX}" y="${cardY + 52}" fill="${p.text2}" font-size="11.5" font-weight="500">${escapeXml(row2Text)}</text>
      <text x="${textX}" y="${cardY + 70}" fill="${p.text3}" font-size="10.5" font-weight="500">${escapeXml(row3Text)}</text>
    </g>

    <!-- Quiet footer hint -->
    <text x="${cx}" y="296" text-anchor="middle" fill="${p.text3}" font-size="10.5" font-weight="500" opacity="${hintOp}">↵ Done  ·  ⌘N Add another  ·  ⌘O Open Calendar</text>
    `,
  );

  const dataUri = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
  return { svg, dataUri };
}
