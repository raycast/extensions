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
  appearance: "dark" | "light";
  now?: Date;
  timeAxis?: TimeAxisWindow | null;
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

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncate(str: string, max: number): string {
  const clean = str.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(1, max - 1))}…`;
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, d.getHours(), d.getMinutes(), d.getSeconds(), 0);
}

function isSameWeekAsNow(date: Date, now: Date): boolean {
  const todayStart = startOfLocalDay(now);
  const sunStart = addDays(todayStart, -todayStart.getDay());
  const satEnd = addDays(sunStart, 6);
  const targetStart = startOfLocalDay(date);
  return targetStart.getTime() >= sunStart.getTime() && targetStart.getTime() <= satEnd.getTime();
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
): { windowStart: string; windowEnd: string } {
  const deltaDays = diffCalendarDays(now, startDate);
  const spanDays = Math.max(1, diffCalendarDays(startDate, endDate) + 1);

  if ((isSameWeekAsNow(startDate, now) || (deltaDays >= -2 && deltaDays <= 7)) && spanDays <= 2) {
    // Cover the surrounding week cleanly
    const base = startOfLocalDay(startDate);
    const sunOffset = base.getDay();
    const weekStart = addDays(base, -Math.max(sunOffset, 2));
    const weekEnd = addDays(weekStart, 13);
    return {
      windowStart: formatLocalISO(weekStart),
      windowEnd: formatLocalISO(new Date(weekEnd.getFullYear(), weekEnd.getMonth(), weekEnd.getDate(), 23, 59, 59)),
    };
  }

  // Otherwise fetch the month(s) covering start..end
  const monthStart = new Date(startDate.getFullYear(), startDate.getMonth(), 1, 0, 0, 0);
  const monthEnd = new Date(endDate.getFullYear(), endDate.getMonth() + 1, 0, 23, 59, 59);
  return {
    windowStart: formatLocalISO(monthStart),
    windowEnd: formatLocalISO(monthEnd),
  };
}

export function detectConflicts(
  startDate: Date,
  endDate: Date,
  isAllDay: boolean,
  existingEvents: ExistingCalendarEvent[],
): ConflictAnalysis {
  const overlappingTimed: ConflictAnalysis["overlappingTimed"] = [];
  let overlappingRangeCount = 0;

  const startKey = formatLocalDateOnly(startDate);
  const endKey = formatLocalDateOnly(endDate);

  const sameDayTimed: Array<{ start: Date; end: Date }> = [];

  for (const ev of existingEvents) {
    const evStart = parseDateInput(ev.startDate, ev.isAllDay);
    const evEnd = parseDateInput(ev.endDate, ev.isAllDay);

    if (isAllDay) {
      const evStartKey = formatLocalDateOnly(evStart);
      const evEndKey = formatLocalDateOnly(evEnd);
      if (evEndKey >= startKey && evStartKey <= endKey) {
        overlappingRangeCount++;
      }
      continue;
    }

    if (ev.isAllDay) continue;

    if (formatLocalDateOnly(evStart) === startKey || formatLocalDateOnly(evEnd) === startKey) {
      sameDayTimed.push({ start: evStart, end: evEnd });
    }

    const overlapStart = Math.max(startDate.getTime(), evStart.getTime());
    const overlapEnd = Math.min(endDate.getTime(), evEnd.getTime());
    if (overlapEnd > overlapStart) {
      overlappingTimed.push({
        event: ev,
        start: evStart,
        end: evEnd,
        overlapMinutes: Math.max(1, Math.round((overlapEnd - overlapStart) / 60_000)),
      });
    }
  }

  let nextFreeStart: Date | null = null;
  if (!isAllDay && overlappingTimed.length > 0) {
    const durationMs = Math.max(15 * 60_000, endDate.getTime() - startDate.getTime());
    const sorted = sameDayTimed.sort((a, b) => a.start.getTime() - b.start.getTime());
    let candidate = Math.max(...overlappingTimed.map((c) => c.end.getTime()));
    const dayLimit = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 23, 0, 0).getTime();

    for (let guard = 0; guard < 24; guard++) {
      const blocker = sorted.find((ev) => ev.start.getTime() < candidate + durationMs && ev.end.getTime() > candidate);
      if (!blocker) {
        if (candidate <= dayLimit) {
          nextFreeStart = new Date(candidate);
        }
        break;
      }
      candidate = Math.max(candidate + 15 * 60_000, blocker.end.getTime());
    }
  }

  return { overlappingTimed, overlappingRangeCount, nextFreeStart };
}

function countEventsOnDay(dateKey: string, existingEvents: ExistingCalendarEvent[]): number {
  let count = 0;
  for (const ev of existingEvents) {
    const sKey = formatLocalDateOnly(parseDateInput(ev.startDate, ev.isAllDay));
    const eKey = formatLocalDateOnly(parseDateInput(ev.endDate, ev.isAllDay));
    if (dateKey >= sKey && dateKey <= eKey) {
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
  const safeBadge = truncate(badgeText, 20);
  const badgeW = Math.max(76, safeBadge.length * 6.8 + 22);
  return `
    <circle cx="9" cy="18" r="5" fill="${accent}"/>
    <text x="22" y="22" fill="${p.text}" font-size="15.5" font-weight="650" letter-spacing="-0.2">${escapeXml(truncate(title, 38))}</text>
    <text x="22" y="40" fill="${p.text2}" font-size="11.5">${escapeXml(truncate(subtitle, 60))}</text>
    <rect x="${w - badgeW - 2}" y="7" width="${badgeW}" height="24" rx="12" fill="${accentSoft}" stroke="${accentBorder}"/>
    <text x="${w - badgeW / 2 - 2}" y="23" text-anchor="middle" fill="${accent}" font-size="11" font-weight="620">${escapeXml(safeBadge)}</text>
    <line x1="2" y1="52" x2="${w - 2}" y2="52" stroke="${p.gridLine}"/>
  `;
}

export function computeStableTimeAxis(
  startDate: Date,
  endDate: Date,
  previous?: TimeAxisWindow | null,
  defaultSpan = 8,
): TimeAxisWindow {
  const evStartHr = startDate.getHours() + startDate.getMinutes() / 60;
  const sameDay = formatLocalDateOnly(startDate) === formatLocalDateOnly(endDate);
  const rawEndHr = sameDay ? endDate.getHours() + endDate.getMinutes() / 60 : 24;
  const evEndHr = Math.min(24, Math.max(evStartHr + 0.5, rawEndHr));
  const neededSpan = Math.min(24, Math.max(defaultSpan, Math.ceil(evEndHr) - Math.floor(evStartHr) + 2));

  if (previous) {
    const prevSpan = Math.max(defaultSpan, previous.endHour - previous.startHour);
    // Keep the axis completely stationary while the event remains inside the visible window.
    if (evStartHr >= previous.startHour && evEndHr <= previous.endHour) {
      return previous;
    }

    const span = Math.max(prevSpan, neededSpan);
    if (evStartHr < previous.startHour) {
      const startHour = Math.max(0, Math.min(24 - span, Math.floor(evStartHr) - 1));
      return { startHour, endHour: Math.min(24, startHour + span) };
    }
    const endHour = Math.min(24, Math.max(span, Math.ceil(evEndHr) + 1));
    return { startHour: Math.max(0, endHour - span), endHour };
  }

  // Initial / stateless placement: snap to a clean 2-hour anchor around the event with generous headroom.
  const centered = Math.floor((evStartHr + evEndHr) / 2 - neededSpan / 2);
  const snapped = Math.round(centered / 2) * 2;
  const startHour = Math.max(0, Math.min(24 - neededSpan, snapped));
  return { startHour, endHour: Math.min(24, startHour + neededSpan) };
}

function renderConflictSvg(input: VizInput, p: Palette, conflicts: ConflictAnalysis): string {
  const W = 560;
  const H = 312;
  const primary = conflicts.overlappingTimed[0];
  const overlapLbl =
    conflicts.overlappingTimed.length === 1
      ? `${primary.overlapMinutes}m Overlap`
      : `${conflicts.overlappingTimed.length} Overlaps`;

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, false, input.calendarTitle),
    overlapLbl,
    p.amber,
    p.amberSoft,
    p.amberBorder,
  );

  // Keep the time axis stationary using the shared sticky time window, expanding only if the conflicting event sits outside.
  const baseAxis = computeStableTimeAxis(input.startDate, input.endDate, input.timeAxis, 8);
  const pStartHr = Math.floor(primary.start.getHours() + primary.start.getMinutes() / 60);
  const pEndHr = Math.ceil(primary.end.getHours() + primary.end.getMinutes() / 60);
  const winStart = Math.max(0, Math.min(baseAxis.startHour, pStartHr));
  const winEnd = Math.min(24, Math.max(baseAxis.endHour, pEndHr));
  const winSpan = Math.max(4, winEnd - winStart);
  const startY = 70;
  const usableH = 192;
  const rowH = usableH / winSpan;
  const yAt = (d: Date) => {
    const hrs = d.getHours() + d.getMinutes() / 60;
    return startY + Math.max(0, Math.min(winSpan, hrs - winStart)) * rowH;
  };

  let lines = "";
  for (let i = 0; i <= winSpan; i++) {
    const hr = winStart + i;
    const y = startY + i * rowH;
    const lbl = hr === 0 || hr === 24 ? "12 AM" : hr < 12 ? `${hr} AM` : hr === 12 ? "12 PM" : `${hr - 12} PM`;
    lines += `<text x="44" y="${y + 4}" text-anchor="end" fill="${p.text3}" font-size="10.5">${lbl}</text>`;
    lines += `<line x1="56" y1="${y}" x2="${W - 4}" y2="${y}" stroke="${p.gridLineSoft}"/>`;
  }

  const defs = `<defs><pattern id="cf-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="${p.amber}" stroke-width="2" stroke-opacity="0.35"/></pattern></defs>`;

  const halfW = (W - 76) / 2 - 4;
  const yEx1 = yAt(primary.start);
  const yEx2 = Math.max(yEx1 + 28, yAt(primary.end));
  const yNew1 = yAt(input.startDate);
  const yNew2 = Math.max(yNew1 + 28, yAt(input.endDate));

  const existingEv = `
    <rect x="64" y="${yEx1}" width="${halfW}" height="${yEx2 - yEx1}" rx="8" fill="${p.ghostBg}" stroke="${p.ghostBorder}" stroke-width="1.2"/>
    <circle cx="78" cy="${yEx1 + 14}" r="3.5" fill="${p.text3}"/>
    <text x="88" y="${yEx1 + 18}" fill="${p.text2}" font-size="11.5" font-weight="600">${escapeXml(truncate(primary.event.title, 22))}</text>
    <text x="78" y="${yEx1 + 31}" fill="${p.text3}" font-size="10">Existing · ${formatCompactTime(primary.start)}–${formatCompactTime(primary.end)}</text>
  `;

  const rx = 64 + halfW + 8;
  const newEv = `
    <rect x="${rx}" y="${yNew1}" width="${halfW}" height="${yNew2 - yNew1}" rx="8" fill="${p.amberSoft}" stroke="${p.amberBorder}" stroke-width="1.5"/>
    <circle cx="${rx + 14}" cy="${yNew1 + 14}" r="3.5" fill="${p.amber}"/>
    <text x="${rx + 24}" y="${yNew1 + 18}" fill="${p.text}" font-size="11.5" font-weight="650">${escapeXml(truncate(input.title, 22))}</text>
    <text x="${rx + 14}" y="${yNew1 + 31}" fill="${p.amber}" font-size="10" font-weight="550">${formatCompactTime(input.startDate)}–${formatCompactTime(input.endDate)} · New</text>
  `;

  const ovTop = Math.max(yEx1, yNew1);
  const ovBot = Math.max(ovTop + 8, Math.min(yEx2, yNew2));
  const overlapBand = `<rect x="60" y="${ovTop}" width="${W - 66}" height="${ovBot - ovTop}" rx="4" fill="url(#cf-hatch)"/>`;

  const freeText = conflicts.nextFreeStart
    ? `Next free slot: ${formatShortTime(conflicts.nextFreeStart)} (press ⌘S to snap · ⌥↑/↓ ±30m)`
    : "Press ⌥↑ / ⌥↓ to shift ±30m · ⌥←/→ ±1d · ↵ save anyway";
  const footer = `
    <rect x="4" y="${H - 32}" width="${W - 8}" height="26" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="${H - 19}" r="3.5" fill="${p.amber}"/>
    <text x="29" y="${H - 15}" fill="${p.text2}" font-size="10.8">${escapeXml(freeText)}</text>
  `;

  return svgWrap(W, H, p, defs + top + lines + existingEv + newEv + overlapBand + footer);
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

function renderOvernightSvg(input: VizInput, p: Palette): string {
  const W = 560;
  const H = 266;
  const dur = formatDurationLabel(input.startDate, input.endDate, false);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, false, input.calendarTitle),
    `${dur} · Overnight`,
    p.indigo,
    p.indigoSoft,
    p.indigoBorder,
  );

  const tx = 6;
  const tw = W - 12;
  const ty = 110;
  const th = 84;

  // Window: 2h before start (min 18:00) through 2h after end (max +14h after midnight)
  const startHrs = input.startDate.getHours() + input.startDate.getMinutes() / 60;
  const endHrsAfterMidnight = input.endDate.getHours() + input.endDate.getMinutes() / 60;
  const winStart = Math.max(12, Math.floor(startHrs) - 2);
  const winEnd = Math.min(36, 24 + Math.ceil(endHrsAfterMidnight) + 2);
  const totalSpan = Math.max(6, winEnd - winStart);
  const xFor = (absHr: number) => tx + ((absHr - winStart) / totalSpan) * tw;

  const midX = xFor(24);
  const sDayLbl = `${DOW_UPPER[input.startDate.getDay()]}, ${MONTH_SHORT[input.startDate.getMonth()].toUpperCase()} ${input.startDate.getDate()}`;
  const eDayLbl = `${DOW_UPPER[input.endDate.getDay()]}, ${MONTH_SHORT[input.endDate.getMonth()].toUpperCase()} ${input.endDate.getDate()}`;

  const backdrop = `
    <rect x="${tx}" y="${ty}" width="${tw}" height="${th}" rx="12" fill="${p.nightBg}" stroke="${p.border}"/>
    <line x1="${midX}" y1="${ty - 24}" x2="${midX}" y2="${ty + th + 24}" stroke="${p.indigo}" stroke-dasharray="4 4" stroke-opacity="0.7"/>
    <rect x="${midX - 46}" y="${ty - 32}" width="92" height="20" rx="10" fill="${p.surface2}" stroke="${p.border}"/>
    <text x="${midX}" y="${ty - 19}" text-anchor="middle" fill="${p.text2}" font-size="9.5" font-weight="650">12:00 AM · NEXT</text>
    <text x="${tx + 8}" y="${ty - 10}" fill="${p.text2}" font-size="11" font-weight="650">${sDayLbl}</text>
    <text x="${tx + tw - 8}" y="${ty - 10}" text-anchor="end" fill="${p.text2}" font-size="11" font-weight="650">${eDayLbl}</text>
  `;

  let ticks = "";
  const step = totalSpan > 14 ? 3 : 2;
  for (let hr = Math.ceil(winStart / step) * step; hr <= winEnd; hr += step) {
    const x = xFor(hr);
    const mod = hr % 24;
    const lbl = mod === 0 ? "12 AM" : mod < 12 ? `${mod} AM` : mod === 12 ? "12 PM" : `${mod - 12} PM`;
    ticks += `<line x1="${x}" y1="${ty}" x2="${x}" y2="${ty + th}" stroke="${p.gridLineSoft}"/>`;
    ticks += `<text x="${x}" y="${ty + th + 18}" text-anchor="middle" fill="${p.text3}" font-size="9.5">${lbl}</text>`;
  }

  const x1 = xFor(startHrs);
  const x2 = Math.max(x1 + 90, xFor(24 + endHrsAfterMidnight));
  const bar = `
    <rect x="${x1}" y="${ty + 15}" width="${Math.min(x2 - x1, tx + tw - x1 - 4)}" height="48" rx="11" fill="${p.indigoSoft}" stroke="${p.indigoBorder}" stroke-width="1.6"/>
    <circle cx="${x1 + 14}" cy="${ty + 39}" r="4.5" fill="${p.indigo}"/>
    <text x="${(x1 + Math.min(x2, tx + tw - 4)) / 2}" y="${ty + 35}" text-anchor="middle" fill="${p.text}" font-size="12" font-weight="650">${escapeXml(truncate(input.title, 26))}</text>
    <text x="${(x1 + Math.min(x2, tx + tw - 4)) / 2}" y="${ty + 51}" text-anchor="middle" fill="${p.indigo}" font-size="10.5" font-weight="600">${formatShortTime(input.startDate)} → ${formatShortTime(input.endDate)}</text>
  `;

  return svgWrap(W, H, p, top + backdrop + ticks + bar);
}

function renderSameDaySvg(input: VizInput, p: Palette, now: Date): string {
  const W = 560;
  const H = 316;
  const badge = formatRelativeBadge(input.startDate, input.endDate, false, now);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, false, input.calendarTitle),
    badge,
    p.emerald,
    p.emeraldSoft,
    p.emeraldBorder,
  );

  const nowHr = now.getHours() + now.getMinutes() / 60;
  const evStartHr = input.startDate.getHours() + input.startDate.getMinutes() / 60;
  const evEndHr = input.endDate.getHours() + input.endDate.getMinutes() / 60;
  const axis = computeStableTimeAxis(input.startDate, input.endDate, input.timeAxis, 8);
  const winStart = axis.startHour;
  const winEnd = axis.endHour;
  const totalHrs = Math.max(4, winEnd - winStart);

  const startY = 72;
  const usableH = 228;
  const yAt = (hr: number) => startY + ((hr - winStart) / totalHrs) * usableH;

  let lines = "";
  const step = totalHrs > 9 ? 2 : 1;
  for (let hr = winStart; hr <= winEnd; hr += step) {
    const y = yAt(hr);
    const lbl = hr === 0 ? "12 AM" : hr < 12 ? `${hr} AM` : hr === 12 ? "12 PM" : hr === 24 ? "12 AM" : `${hr - 12} PM`;
    lines += `<text x="44" y="${y + 4}" text-anchor="end" fill="${p.text3}" font-size="10">${lbl}</text>`;
    lines += `<line x1="56" y1="${y}" x2="${W - 4}" y2="${y}" stroke="${p.gridLineSoft}"/>`;
  }

  const todayKey = formatLocalDateOnly(input.startDate);
  let existing = "";
  for (const ev of input.existingEvents) {
    if (ev.isAllDay) continue;
    const s = parseDateInput(ev.startDate, false);
    const e = parseDateInput(ev.endDate, false);
    if (formatLocalDateOnly(s) !== todayKey) continue;
    const sHr = s.getHours() + s.getMinutes() / 60;
    const eHr = e.getHours() + e.getMinutes() / 60;
    if (eHr <= winStart || sHr >= winEnd) continue;
    const y1 = Math.max(startY, yAt(sHr)) + 1;
    const y2 = Math.min(startY + usableH, yAt(eHr)) - 1;
    const h = Math.max(22, y2 - y1);
    existing += `
      <rect x="64" y="${y1}" width="${W - 72}" height="${h}" rx="7" fill="${p.ghostBg}" stroke="${p.ghostBorder}"/>
      <circle cx="77" cy="${y1 + Math.min(13, h / 2)}" r="3" fill="${p.text3}"/>
      <text x="87" y="${y1 + Math.min(17, h / 2 + 4)}" fill="${p.ghostText}" font-size="11">${escapeXml(truncate(ev.title, 34))} · ${formatCompactTime(s)}–${formatCompactTime(e)}</text>
    `;
  }

  const yEv1 = Math.max(startY, yAt(evStartHr));
  const yEvH = Math.max(30, yAt(evEndHr) - yEv1);
  const newEv = `
    <rect x="64" y="${yEv1}" width="${W - 72}" height="${yEvH}" rx="9" fill="${p.emeraldSoft}" stroke="${p.emeraldBorder}" stroke-width="1.5"/>
    <circle cx="78" cy="${yEv1 + 15}" r="4" fill="${p.emerald}"/>
    <text x="89" y="${yEv1 + 19}" fill="${p.text}" font-size="12.5" font-weight="640">${escapeXml(truncate(input.title, 30))}</text>
    <text x="${W - 18}" y="${yEv1 + 19}" text-anchor="end" fill="${p.emerald}" font-size="11" font-weight="600">${formatCompactTime(input.startDate)}–${formatCompactTime(input.endDate)} · ${formatDurationLabel(input.startDate, input.endDate, false)}</text>
  `;

  let nowLine = "";
  if (nowHr >= winStart && nowHr <= winEnd) {
    const yNow = yAt(nowHr);
    const nowLbl = `NOW ${formatCompactTime(now)}`;
    nowLine = `
      <line x1="56" y1="${yNow}" x2="${W - 4}" y2="${yNow}" stroke="${p.coral}" stroke-width="1.5"/>
      <circle cx="56" cy="${yNow}" r="3.5" fill="${p.coral}"/>
      <rect x="${W - 76}" y="${yNow - 9}" width="72" height="18" rx="9" fill="${p.coral}"/>
      <text x="${W - 40}" y="${yNow + 3.5}" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700">${escapeXml(nowLbl)}</text>
    `;
  }

  return svgWrap(W, H, p, top + lines + existing + newEv + nowLine);
}

function renderWeekTimedSvg(input: VizInput, p: Palette, now: Date): string {
  const W = 560;
  const H = 332;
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

  // Build 7-day window anchored to Sunday of the target's week when in the current week, else rolling 7 days from Today
  const todayStart = startOfLocalDay(now);
  const targetStart = startOfLocalDay(input.startDate);
  const sunOfTarget = addDays(targetStart, -targetStart.getDay());
  const windowOrigin = isSameWeekAsNow(input.startDate, now)
    ? sunOfTarget
    : diffCalendarDays(todayStart, targetStart) < 0
      ? addDays(targetStart, -1)
      : todayStart;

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
  const evStartHr = input.startDate.getHours() + input.startDate.getMinutes() / 60;
  const evEndHr = input.endDate.getHours() + input.endDate.getMinutes() / 60;
  const axis = computeStableTimeAxis(input.startDate, input.endDate, input.timeAxis, 8);
  const winStart = axis.startHour;
  const winSpan = Math.max(4, axis.endHour - axis.startHour);
  const rowH = Math.floor((H - gridTop - 12) / winSpan);
  const yAt = (hr: number) => gridTop + (hr - winStart) * rowH;

  let cols = "";
  days.forEach((day, idx) => {
    const x = leftPad + idx * colW;
    if (day.target) {
      cols += `<rect x="${x + 2}" y="${hdrY - 4}" width="${colW - 4}" height="${H - hdrY - 10}" rx="8" fill="${p.blueSoft}" fill-opacity="0.36"/>`;
    } else if (day.wknd) {
      cols += `<rect x="${x + 2}" y="${gridTop}" width="${colW - 4}" height="${H - gridTop - 14}" rx="6" fill="${p.weekendBg}"/>`;
    }
    cols += `<text x="${x + colW / 2}" y="${hdrY + 8}" text-anchor="middle" fill="${day.target ? p.blue : p.text3}" font-size="9.5" font-weight="650">${day.dow}</text>`;
    if (day.target) {
      cols += `<circle cx="${x + colW / 2}" cy="${hdrY + 22}" r="10" fill="${p.blue}"/>`;
      cols += `<text x="${x + colW / 2}" y="${hdrY + 26}" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700">${day.num}</text>`;
    } else if (day.today) {
      cols += `<circle cx="${x + colW / 2}" cy="${hdrY + 22}" r="10" fill="${p.todayBg}" stroke="${p.todayRing}" stroke-width="1"/>`;
      cols += `<text x="${x + colW / 2}" y="${hdrY + 26}" text-anchor="middle" fill="${p.coral}" font-size="11" font-weight="700">${day.num}</text>`;
    } else {
      cols += `<text x="${x + colW / 2}" y="${hdrY + 26}" text-anchor="middle" fill="${p.text2}" font-size="11.5" font-weight="550">${day.num}</text>`;
    }
    if (idx > 0) {
      cols += `<line x1="${x}" y1="${gridTop}" x2="${x}" y2="${H - 14}" stroke="${p.gridLineSoft}"/>`;
    }
  });

  let hours = "";
  for (let i = 0; i <= winSpan; i++) {
    const hr = winStart + i;
    const y = gridTop + i * rowH;
    const lbl = hr === 0 ? "12a" : hr < 12 ? `${hr}a` : hr === 12 ? "12p" : hr === 24 ? "12a" : `${hr - 12}p`;
    hours += `<text x="${leftPad - 8}" y="${y + 4}" text-anchor="end" fill="${p.text3}" font-size="9.5">${lbl}</text>`;
    hours += `<line x1="${leftPad}" y1="${y}" x2="${W - rightPad}" y2="${y}" stroke="${p.gridLineSoft}"/>`;
  }

  let ghosts = "";
  for (const ev of input.existingEvents) {
    if (ev.isAllDay) continue;
    const s = parseDateInput(ev.startDate, false);
    const e = parseDateInput(ev.endDate, false);
    const colIdx = days.findIndex((d) => d.key === formatLocalDateOnly(s));
    if (colIdx === -1) continue;
    const sHr = s.getHours() + s.getMinutes() / 60;
    const eHr = e.getHours() + e.getMinutes() / 60;
    if (eHr <= winStart || sHr >= winStart + winSpan) continue;
    const y1 = Math.max(gridTop, yAt(sHr)) + 1;
    const y2 = Math.min(gridTop + winSpan * rowH, yAt(eHr)) - 1;
    const h = Math.max(16, y2 - y1);
    const x = leftPad + colIdx * colW + 4;
    ghosts += `<rect x="${x}" y="${y1}" width="${colW - 8}" height="${h}" rx="5" fill="${p.ghostBg}" stroke="${p.ghostBorder}"/>`;
    if (h >= 18) {
      ghosts += `<text x="${x + 5}" y="${y1 + 12}" fill="${p.ghostText}" font-size="8.8">${escapeXml(truncate(ev.title, 8))}</text>`;
    }
  }

  const targetCol = Math.max(
    0,
    days.findIndex((d) => d.target),
  );
  const fx = leftPad + targetCol * colW + 3;
  const fy = Math.max(gridTop, yAt(evStartHr));
  const fh = Math.max(28, Math.min(gridTop + winSpan * rowH - fy, (evEndHr - evStartHr) * rowH));
  const targetEv = `
    <rect x="${fx}" y="${fy}" width="${colW - 6}" height="${fh}" rx="6" fill="${p.blue}" fill-opacity="0.94"/>
    <text x="${fx + 6}" y="${fy + 13}" fill="#ffffff" font-size="9.5" font-weight="700">${escapeXml(truncate(input.title, 8))}</text>
    <text x="${fx + 6}" y="${fy + 24}" fill="rgba(255,255,255,0.9)" font-size="8.2">${formatCompactTime(input.startDate)}</text>
  `;

  return svgWrap(W, H, p, top + cols + hours + ghosts + targetEv);
}

function renderWeekAllDaySvg(input: VizInput, p: Palette, now: Date): string {
  const W = 560;
  const H = 258;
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

  const todayStart = startOfLocalDay(now);
  const targetStart = startOfLocalDay(input.startDate);
  const sunOfTarget = addDays(targetStart, -targetStart.getDay());
  const todayKey = formatLocalDateOnly(now);
  const targetKey = formatLocalDateOnly(input.startDate);
  const delta = diffCalendarDays(todayStart, targetStart);
  const origin = isSameWeekAsNow(input.startDate, now)
    ? sunOfTarget
    : delta >= 0 && delta <= 6
      ? todayStart
      : addDays(targetStart, -3);

  const pad = 4;
  const gap = 8;
  const cardW = (W - pad * 2 - gap * 6) / 7;
  const cardY = 72;
  const cardH = 122;

  let cards = "";
  let targetDayEvents = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(origin, i);
    const key = formatLocalDateOnly(d);
    const isToday = key === todayKey;
    const isTarget = key === targetKey;
    const busy = Math.min(4, countEventsOnDay(key, input.existingEvents));
    if (isTarget) targetDayEvents = busy;

    const x = pad + i * (cardW + gap);
    const bg = isTarget ? p.coralSoft : isToday ? p.surface2 : p.surface;
    const brd = isTarget ? p.coralBorder : isToday ? p.todayRing : p.border;
    const bw = isTarget ? 1.6 : 1;

    cards += `
      <rect x="${x}" y="${cardY}" width="${cardW}" height="${cardH}" rx="12" fill="${bg}" stroke="${brd}" stroke-width="${bw}"/>
      <text x="${x + cardW / 2}" y="${cardY + 24}" text-anchor="middle" fill="${isTarget ? p.coral : p.text3}" font-size="10" font-weight="650">${DOW_UPPER[d.getDay()]}</text>
      <text x="${x + cardW / 2}" y="${cardY + 56}" text-anchor="middle" fill="${isTarget ? p.text : p.text2}" font-size="22" font-weight="700">${d.getDate()}</text>
    `;

    if (isTarget) {
      cards += `
        <rect x="${x + 7}" y="${cardY + 69}" width="${cardW - 14}" height="18" rx="9" fill="${p.coral}"/>
        <text x="${x + cardW / 2}" y="${cardY + 81}" text-anchor="middle" fill="#ffffff" font-size="8.8" font-weight="700">ALL DAY</text>
      `;
    } else if (isToday) {
      cards += `<text x="${x + cardW / 2}" y="${cardY + 76}" text-anchor="middle" fill="${p.coral}" font-size="9" font-weight="650">TODAY</text>`;
    }

    if (busy > 0) {
      const span = (busy - 1) * 7;
      for (let b = 0; b < busy; b++) {
        const dx = x + cardW / 2 - span / 2 + b * 7;
        cards += `<circle cx="${dx}" cy="${cardY + 98}" r="2.2" fill="${isTarget ? p.coral : p.text3}" fill-opacity="0.75"/>`;
      }
    } else if (isTarget) {
      cards += `<text x="${x + cardW / 2}" y="${cardY + 100}" text-anchor="middle" fill="${p.coral}" font-size="8.5" font-weight="550">Open day</text>`;
    }
  }

  const endWindow = addDays(origin, 6);
  const footMsg =
    targetDayEvents > 0
      ? `${targetDayEvents} other ${targetDayEvents === 1 ? "event" : "events"} on ${DOW_SHORT[input.startDate.getDay()]} · ⌥←/→ ±1d · ⌥↑/↓ ±1wk`
      : `All-day banner · Window ${MONTH_SHORT[origin.getMonth()]} ${origin.getDate()} – ${MONTH_SHORT[endWindow.getMonth()]} ${endWindow.getDate()}`;
  const footerBar = `
    <rect x="4" y="210" width="${W - 8}" height="32" rx="9" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="19" cy="226" r="4" fill="${p.coral}"/>
    <text x="31" y="230" fill="${p.text2}" font-size="11">${escapeXml(footMsg)}</text>
  `;

  return svgWrap(W, H, p, top + cards + footerBar);
}

function renderMonthSvg(input: VizInput, p: Palette, now: Date, dayEventCount: number): string {
  const W = 560;
  const H = 304;
  const badge = formatRelativeBadge(input.startDate, input.endDate, input.isAllDay, now);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    badge,
    p.indigo,
    p.indigoSoft,
    p.indigoBorder,
  );

  const year = input.startDate.getFullYear();
  const month = input.startDate.getMonth();
  const targetDay = input.startDate.getDate();
  const todayKey = formatLocalDateOnly(now);

  const calX = 4;
  const calY = 66;
  const calW = 342;
  const cells = getMonthCells(year, month);
  const rows = cells.length / 7;
  const cellW = calW / 7;
  const cellH = rows > 5 ? 29 : 34;

  let grid = `<text x="${calX}" y="${calY + 14}" fill="${p.text}" font-size="13" font-weight="650">${MONTH_NAMES[month]} ${year}</text>`;
  ["S", "M", "T", "W", "T", "F", "S"].forEach((d, i) => {
    grid += `<text x="${calX + i * cellW + cellW / 2}" y="${calY + 34}" text-anchor="middle" fill="${p.text3}" font-size="10" font-weight="600">${d}</text>`;
  });

  cells.forEach((c, idx) => {
    const col = idx % 7;
    const row = Math.floor(idx / 7);
    const cx = calX + col * cellW + cellW / 2;
    const cy = calY + 42 + row * cellH + cellH / 2;
    const isTarget = c.inMonth && c.day === targetDay;
    const isToday = c.dateKey === todayKey;

    if (isTarget) {
      grid += `<rect x="${cx - 15}" y="${cy - 11}" width="30" height="22" rx="7" fill="${p.indigo}"/>`;
      grid += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700">${c.day}</text>`;
    } else {
      if (isToday) {
        grid += `<circle cx="${cx}" cy="${cy}" r="10" fill="${p.todayBg}" stroke="${p.todayRing}" stroke-width="1"/>`;
      }
      grid += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="${isToday ? p.coral : c.inMonth ? p.text2 : p.text3}" fill-opacity="${c.inMonth ? 1 : 0.3}" font-size="11.5" font-weight="${isToday ? 700 : 500}">${c.day}</text>`;
      if (c.inMonth && countEventsOnDay(c.dateKey, input.existingEvents) > 0) {
        grid += `<circle cx="${cx}" cy="${cy + 10}" r="1.7" fill="${p.text3}" fill-opacity="0.7"/>`;
      }
    }
  });

  const rx = 362;
  const rw = W - rx - 4;
  const deltaDays = diffCalendarDays(now, input.startDate);
  const weeksAway = Math.max(1, Math.round(Math.abs(deltaDays) / 7));
  const distText =
    deltaDays >= 0
      ? `${weeksAway} ${weeksAway === 1 ? "week" : "weeks"} from today`
      : `${Math.abs(deltaDays)} days ago`;
  const timeText = input.isAllDay
    ? "All-day event"
    : `${formatShortTime(input.startDate)} – ${formatShortTime(input.endDate)}`;
  const loadText =
    dayEventCount > 0
      ? `${dayEventCount} other ${dayEventCount === 1 ? "event" : "events"} that day`
      : `Calendar: ${truncate(input.calendarTitle || "Default", 16)}`;

  const rightPanel = `
    <rect x="${rx}" y="${calY + 4}" width="${rw}" height="198" rx="12" fill="${p.surface}" stroke="${p.border}"/>
    <text x="${rx + 14}" y="${calY + 28}" fill="${p.text3}" font-size="10" font-weight="600" letter-spacing="0.5">TARGET DATE</text>
    <text x="${rx + 14}" y="${calY + 52}" fill="${p.text}" font-size="17.5" font-weight="700">${DOW_SHORT[input.startDate.getDay()]}, ${MONTH_SHORT[month]} ${targetDay}</text>
    <text x="${rx + 14}" y="${calY + 70}" fill="${p.indigo}" font-size="11.5" font-weight="600">${escapeXml(timeText)}</text>
    <line x1="${rx + 14}" y1="${calY + 86}" x2="${rx + rw - 14}" y2="${calY + 86}" stroke="${p.gridLine}"/>
    <text x="${rx + 14}" y="${calY + 106}" fill="${p.text3}" font-size="10" font-weight="600" letter-spacing="0.5">DISTANCE</text>
    <text x="${rx + 14}" y="${calY + 123}" fill="${p.text2}" font-size="11.5">${escapeXml(distText)}</text>
    <line x1="${rx + 14}" y1="${calY + 138}" x2="${rx + rw - 14}" y2="${calY + 138}" stroke="${p.gridLine}" stroke-width="2"/>
    <circle cx="${rx + 16}" cy="${calY + 138}" r="3.5" fill="${p.coral}"/>
    <circle cx="${rx + rw - 16}" cy="${calY + 138}" r="4.5" fill="${p.indigo}"/>
    <text x="${rx + 14}" y="${calY + 154}" fill="${p.text3}" font-size="9.5">${MONTH_SHORT[now.getMonth()]} ${now.getDate()}</text>
    <text x="${rx + rw - 14}" y="${calY + 154}" text-anchor="end" fill="${p.indigo}" font-size="9.5" font-weight="600">${MONTH_SHORT[month]} ${targetDay}</text>
    <text x="${rx + 14}" y="${calY + 184}" fill="${p.text2}" font-size="10.5">${escapeXml(loadText)}</text>
  `;

  return svgWrap(W, H, p, top + grid + rightPanel);
}

function renderMultiDaySvg(input: VizInput, p: Palette, conflicts: ConflictAnalysis): string {
  const W = 560;
  const H = 298;
  const spanDays = Math.max(2, diffCalendarDays(input.startDate, input.endDate) + 1);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    `${spanDays} days`,
    p.purple,
    p.purpleSoft,
    p.purpleBorder,
  );

  const year = input.startDate.getFullYear();
  const month = input.startDate.getMonth();
  const startDay = input.startDate.getDate();
  const endDay = input.endDate.getDate();

  const calX = 4;
  const calY = 66;
  const calW = W - 8;
  const cells = getMonthCells(year, month);
  const rows = cells.length / 7;
  const cellW = calW / 7;
  const cellH = rows > 5 ? 27 : 32;

  let grid = `<text x="${calX}" y="${calY + 14}" fill="${p.text}" font-size="13" font-weight="650">${MONTH_NAMES[month]} ${year}</text>`;
  grid += `<text x="${W - 4}" y="${calY + 14}" text-anchor="end" fill="${p.purple}" font-size="11.5" font-weight="600">${MONTH_SHORT[month]} ${startDay} → ${MONTH_SHORT[month]} ${endDay}</text>`;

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
        bars += `<rect x="${bx}" y="${by}" width="${bw}" height="${cellH - 6}" rx="11" fill="${p.purpleSoft}" stroke="${p.purpleBorder}" stroke-width="1.3"/>`;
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
      nums += `<circle cx="${cx}" cy="${cy}" r="10.5" fill="${p.purple}"/>`;
    }
    nums += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="${isEnd ? "#ffffff" : isMid ? p.text : c.inMonth ? p.text2 : p.text3}" fill-opacity="${c.inMonth ? 1 : 0.28}" font-size="11.5" font-weight="${isEnd || isMid ? 700 : 500}">${c.day}</text>`;
  });

  const noteText =
    conflicts.overlappingRangeCount > 0
      ? `Heads up: ${conflicts.overlappingRangeCount} existing ${conflicts.overlappingRangeCount === 1 ? "event falls" : "events fall"} during ${MONTH_SHORT[month]} ${startDay}–${endDay}`
      : `Clear stretch · ${spanDays} consecutive days (${DOW_SHORT[input.startDate.getDay()]} – ${DOW_SHORT[input.endDate.getDay()]})`;

  const ctxNote = `
    <rect x="4" y="${H - 30}" width="${W - 8}" height="24" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <circle cx="18" cy="${H - 18}" r="3.5" fill="${conflicts.overlappingRangeCount > 0 ? p.amber : p.purple}"/>
    <text x="28" y="${H - 14}" fill="${p.text2}" font-size="10.8">${escapeXml(noteText)}</text>
  `;

  return svgWrap(W, H, p, top + grid + bars + nums + ctxNote);
}

function renderCrossMonthSvg(input: VizInput, p: Palette, now: Date): string {
  const W = 560;
  const H = 296;
  const spanDays = Math.max(2, diffCalendarDays(input.startDate, input.endDate) + 1);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    `${spanDays}d · Cross-Month`,
    p.coral,
    p.coralSoft,
    p.coralBorder,
  );

  const startKey = formatLocalDateOnly(input.startDate);
  const endKey = formatLocalDateOnly(input.endDate);
  const todayKey = formatLocalDateOnly(now);

  function renderMiniMonth(x0: number, y0: number, year: number, month: number): string {
    const w = 236;
    const innerW = w - 16;
    const cw = innerW / 7;
    const cells = getMonthCells(year, month);
    const rows = cells.length / 7;
    const ch = rows > 5 ? 23 : 26;

    let out = `
      <rect x="${x0}" y="${y0}" width="${w}" height="196" rx="12" fill="${p.surface}" stroke="${p.border}"/>
      <text x="${x0 + 12}" y="${y0 + 22}" fill="${p.text}" font-size="12" font-weight="650">${MONTH_NAMES[month]} ${year}</text>
    `;
    ["S", "M", "T", "W", "T", "F", "S"].forEach((d, i) => {
      out += `<text x="${x0 + 8 + i * cw + cw / 2}" y="${y0 + 39}" text-anchor="middle" fill="${p.text3}" font-size="9" font-weight="600">${d}</text>`;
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
          const ry = y0 + 45 + r * ch + 2;
          out += `<rect x="${rx}" y="${ry}" width="${rw}" height="${ch - 4}" rx="8" fill="${p.coralSoft}" stroke="${p.coralBorder}"/>`;
          runStart = -1;
        }
      }
    }

    cells.forEach((cell, idx) => {
      const col = idx % 7;
      const row = Math.floor(idx / 7);
      const cx = x0 + 8 + col * cw + cw / 2;
      const cy = y0 + 45 + row * ch + ch / 2;
      const on = cell.inMonth && cell.dateKey >= startKey && cell.dateKey <= endKey;
      const isEndpoint = cell.inMonth && (cell.dateKey === startKey || cell.dateKey === endKey);
      const isToday = cell.inMonth && cell.dateKey === todayKey;

      if (isToday && !isEndpoint) {
        out += `<circle cx="${cx}" cy="${cy}" r="8.5" fill="none" stroke="${p.text3}" stroke-dasharray="2 2"/>`;
      }
      if (isEndpoint) {
        out += `<circle cx="${cx}" cy="${cy}" r="9.5" fill="${p.coral}"/>`;
      }
      const fill = isEndpoint ? "#ffffff" : on ? p.text : cell.inMonth ? p.text2 : p.text3;
      out += `<text x="${cx}" y="${cy + 3.5}" text-anchor="middle" fill="${fill}" fill-opacity="${cell.inMonth ? 1 : 0.25}" font-size="10.5" font-weight="${on ? 700 : 500}">${cell.day}</text>`;
    });
    return out;
  }

  const leftM = renderMiniMonth(4, 68, input.startDate.getFullYear(), input.startDate.getMonth());
  const rightM = renderMiniMonth(W - 240, 68, input.endDate.getFullYear(), input.endDate.getMonth());
  const bridgeLbl =
    input.endDate.getFullYear() !== input.startDate.getFullYear()
      ? String(input.endDate.getFullYear())
      : MONTH_SHORT[input.endDate.getMonth()];

  const bridge = `
    <path d="M248 166 H310" stroke="${p.coral}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M304 161 L310 166 L304 171" fill="none" stroke="${p.coral}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="280" y="154" text-anchor="middle" fill="${p.text3}" font-size="9.5" font-weight="650">${bridgeLbl}</text>
  `;

  return svgWrap(W, H, p, top + leftM + rightM + bridge);
}

function renderFarOutSvg(input: VizInput, p: Palette, now: Date): string {
  const W = 560;
  const H = 304;
  const badge = formatRelativeBadge(input.startDate, input.endDate, input.isAllDay, now);
  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    badge,
    p.blue,
    p.blueSoft,
    p.blueBorder,
  );

  // 12-month horizon strip starting at current month
  const sx = 4;
  const sy = 66;
  const sw = W - 8;
  const gap = 4;
  const mw = (sw - gap * 11) / 12;

  const targetYm = input.startDate.getFullYear() * 12 + input.startDate.getMonth();
  const nowYm = now.getFullYear() * 12 + now.getMonth();

  let strip = "";
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const ym = d.getFullYear() * 12 + d.getMonth();
    const isNow = i === 0;
    const isTarget = ym === targetYm;
    const isBetween = ym > nowYm && ym < targetYm;
    const showYr = i === 0 || d.getMonth() === 0 || isTarget;
    const x = sx + i * (mw + gap);

    const fill = isTarget ? p.blue : isNow ? p.todayBg : isBetween ? p.blueSoft : p.surface;
    const brd = isTarget ? p.blue : isNow ? p.todayRing : p.border;
    const tc = isTarget ? "#ffffff" : isNow ? p.coral : p.text2;

    strip += `
      <rect x="${x}" y="${sy}" width="${mw}" height="32" rx="7" fill="${fill}" fill-opacity="${isBetween ? 0.45 : 1}" stroke="${brd}"/>
      <text x="${x + mw / 2}" y="${sy + 15}" text-anchor="middle" fill="${tc}" font-size="9.5" font-weight="650">${MONTH_SHORT[d.getMonth()]}</text>
      <text x="${x + mw / 2}" y="${sy + 26}" text-anchor="middle" fill="${isTarget ? "rgba(255,255,255,0.85)" : p.text3}" font-size="8">${showYr ? `'${String(d.getFullYear()).slice(2)}` : ""}</text>
    `;
  }

  const year = input.startDate.getFullYear();
  const month = input.startDate.getMonth();
  const targetDay = input.startDate.getDate();
  const calX = 4;
  const calY = 114;
  const calW = 328;
  const cells = getMonthCells(year, month);
  const rows = cells.length / 7;
  const cellW = calW / 7;
  const cellH = rows > 5 ? 22 : 26;

  let grid = `<text x="${calX}" y="${calY + 12}" fill="${p.text}" font-size="12.5" font-weight="650">${MONTH_NAMES[month]} ${year}</text>`;
  ["S", "M", "T", "W", "T", "F", "S"].forEach((d, i) => {
    grid += `<text x="${calX + i * cellW + cellW / 2}" y="${calY + 30}" text-anchor="middle" fill="${p.text3}" font-size="9.5" font-weight="600">${d}</text>`;
  });

  cells.forEach((c, idx) => {
    const col = idx % 7;
    const row = Math.floor(idx / 7);
    const cx = calX + col * cellW + cellW / 2;
    const cy = calY + 38 + row * cellH + cellH / 2;
    const isTarget = c.inMonth && c.day === targetDay;
    if (isTarget) {
      grid += `<rect x="${cx - 14}" y="${cy - 10}" width="28" height="20" rx="7" fill="${p.blue}"/>`;
      grid += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#ffffff" font-size="11.5" font-weight="700">${c.day}</text>`;
    } else {
      grid += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="${c.inMonth ? p.text2 : p.text3}" fill-opacity="${c.inMonth ? 1 : 0.25}" font-size="11">${c.day}</text>`;
    }
  });

  const rx = 348;
  const rw = W - rx - 4;
  const deltaDays = diffCalendarDays(now, input.startDate);
  const yrHeader = year !== now.getFullYear() ? "YEAR CHECK" : "FAR HORIZON";
  const timeLine = input.isAllDay
    ? "All-day event"
    : `${formatShortTime(input.startDate)} – ${formatShortTime(input.endDate)}`;

  const guard = `
    <rect x="${rx}" y="${calY + 2}" width="${rw}" height="156" rx="12" fill="${p.surface}" stroke="${p.border}"/>
    <text x="${rx + 14}" y="${calY + 24}" fill="${p.text3}" font-size="9.5" font-weight="650" letter-spacing="0.5">${yrHeader}</text>
    <text x="${rx + 14}" y="${calY + 52}" fill="${p.blue}" font-size="26" font-weight="750" letter-spacing="-0.8">${year}</text>
    <text x="${rx + 14}" y="${calY + 72}" fill="${p.text}" font-size="12" font-weight="600">${DOW_SHORT[input.startDate.getDay()]}, ${MONTH_SHORT[month]} ${targetDay}</text>
    <text x="${rx + 14}" y="${calY + 90}" fill="${p.text2}" font-size="11">${deltaDays >= 0 ? `${deltaDays} days from today` : `${Math.abs(deltaDays)} days ago`}</text>
    <line x1="${rx + 14}" y1="${calY + 108}" x2="${rx + rw - 14}" y2="${calY + 108}" stroke="${p.gridLine}"/>
    <text x="${rx + 14}" y="${calY + 128}" fill="${p.text3}" font-size="10.5">Time:</text>
    <text x="${rx + 14}" y="${calY + 144}" fill="${p.text2}" font-size="10.5" font-weight="550">${escapeXml(timeLine)}</text>
  `;

  return svgWrap(W, H, p, top + strip + grid + guard);
}

function renderAmbiguousSvg(input: VizInput, p: Palette, now: Date): string {
  const W = 560;
  const H = 282;
  const chosenKey = formatLocalDateOnly(input.startDate);
  const todayKey = formatLocalDateOnly(now);
  const altKeys = new Set(input.alternateDates ?? []);

  const top = svgTopBar(
    W,
    p,
    input.title,
    formatSubtitle(input.startDate, input.endDate, input.isAllDay, input.calendarTitle),
    "⌥← / ⌥→ Alt Date",
    p.purple,
    p.purpleSoft,
    p.purpleBorder,
  );

  // Build 3-week strip starting from Sunday of the earliest relevant date (today / chosen / alternates)
  const allDates = [startOfLocalDay(now), startOfLocalDay(input.startDate)];
  for (const k of altKeys) {
    allDates.push(parseDateInput(k, true));
  }
  const earliest = new Date(Math.min(...allDates.map((d) => d.getTime())));
  const stripStart = addDays(earliest, -earliest.getDay());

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
      fill = p.purple;
      brd = p.purple;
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

  const hint = `
    <rect x="4" y="${H - 30}" width="${W - 8}" height="24" rx="7" fill="${p.surface}" stroke="${p.border}"/>
    <text x="16" y="${H - 14}" fill="${p.text2}" font-size="10.5">Multiple plausible dates — press ⌥← or ⌥→ to snap to an alternate date before hitting ↵.</text>
  `;

  return svgWrap(W, H, p, top + grid + hint);
}

export function renderEventVisualization(input: VizInput): VizResult {
  const now = input.now ?? new Date();
  const p = getPalette(input.appearance);
  const conflicts = detectConflicts(input.startDate, input.endDate, input.isAllDay, input.existingEvents);
  const dayEventCount = countEventsOnDay(formatLocalDateOnly(input.startDate), input.existingEvents);

  const deltaDays = diffCalendarDays(now, input.startDate);
  const spanDays = Math.max(1, diffCalendarDays(input.startDate, input.endDate) + 1);
  const sameMonth =
    input.startDate.getFullYear() === input.endDate.getFullYear() &&
    input.startDate.getMonth() === input.endDate.getMonth();
  const crossesMidnightTimed =
    !input.isAllDay && formatLocalDateOnly(input.startDate) !== formatLocalDateOnly(input.endDate);
  const hasAlternates = Boolean(input.alternateDates && input.alternateDates.length > 0);

  let kind: VizKind;
  let label: string;
  let svg: string;

  if (!input.isAllDay && conflicts.overlappingTimed.length > 0) {
    kind = "conflict";
    label = "Conflict Warning";
    svg = renderConflictSvg(input, p, conflicts);
  } else if (input.sourceTimezone && !input.isAllDay) {
    kind = "timezone";
    label = "Timezone Conversion";
    svg = renderTimezoneSvg(input, p);
  } else if (crossesMidnightTimed && spanDays <= 2) {
    kind = "overnight";
    label = "Overnight Timeline";
    svg = renderOvernightSvg(input, p);
  } else if (spanDays > 1 && !sameMonth) {
    kind = "cross-month";
    label = "Cross-Month Range";
    svg = renderCrossMonthSvg(input, p, now);
  } else if (spanDays > 1 && sameMonth) {
    kind = "multi-day";
    label = "Multi-Day Span";
    svg = renderMultiDaySvg(input, p, conflicts);
  } else if (hasAlternates && deltaDays >= 0 && deltaDays <= 21) {
    kind = "ambiguous";
    label = "Date Disambiguation";
    svg = renderAmbiguousSvg(input, p, now);
  } else if (deltaDays === 0 && !input.isAllDay) {
    kind = "same-day";
    label = "Today Timeline";
    svg = renderSameDaySvg(input, p, now);
  } else if ((isSameWeekAsNow(input.startDate, now) || (deltaDays >= -2 && deltaDays <= 6)) && !input.isAllDay) {
    kind = "week-timed";
    label = "7-Day Week View";
    svg = renderWeekTimedSvg(input, p, now);
  } else if ((isSameWeekAsNow(input.startDate, now) || (deltaDays >= -2 && deltaDays <= 6)) && input.isAllDay) {
    kind = "week-allday";
    label = "7-Day Strip";
    svg = renderWeekAllDaySvg(input, p, now);
  } else if (deltaDays > 90 || input.startDate.getFullYear() > now.getFullYear() + (now.getMonth() >= 10 ? 1 : 0)) {
    kind = "far";
    label = "12-Month Horizon";
    svg = renderFarOutSvg(input, p, now);
  } else {
    kind = "month";
    label = "Target Month";
    svg = renderMonthSvg(input, p, now, dayEventCount);
  }

  const dataUri = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
  return { kind, label, svg, dataUri, conflicts, dayEventCount };
}
