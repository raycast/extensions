import { SessionInterval, StatusKind } from "./schedule";
import { HourFormat, addDays, formatClock, toCalendarDate, zonedParts, zonedTimeToDate } from "./time";

export type Appearance = "light" | "dark";

export const SESSION_COLORS: Record<StatusKind, string> = {
  overnight: "#B36BD4",
  pre: "#F29B38",
  regular: "#4FB7A0",
  post: "#8AA8F8",
  closed: "#6E6E73",
};

interface Theme {
  text: string;
  muted: string;
  closed: string;
  tick: string;
  now: string;
  divider: string;
  highlight: string;
}

const THEMES: Record<Appearance, Theme> = {
  dark: {
    text: "#EDEDED",
    muted: "#9A9A9E",
    closed: "#323236",
    tick: "#5A5A5E",
    now: "#FFFFFF",
    divider: "#2C2C30",
    highlight: "#FFFFFF0D",
  },
  light: {
    text: "#1C1C1E",
    muted: "#6E6E73",
    closed: "#E3E3E8",
    tick: "#B8B8BD",
    now: "#1C1C1E",
    divider: "#E5E5EA",
    highlight: "#0000000A",
  },
};

const FONT = `-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif`;

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function svgToMarkdownImage(svg: string, alt = "timeline"): string {
  return `![${alt}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}

// ---------- shared pieces ----------

interface Segment {
  kind: StatusKind;
  start: number;
  end: number;
}

/** Splits [from, to] into session and closed segments. */
function segmentsFor(intervals: SessionInterval[], from: Date, to: Date): Segment[] {
  const a = from.getTime();
  const b = to.getTime();
  const segments: Segment[] = [];
  let cursor = a;
  for (const interval of intervals) {
    const s = Math.max(a, interval.start.getTime());
    const e = Math.min(b, interval.end.getTime());
    if (e <= s) continue;
    if (s > cursor) segments.push({ kind: "closed", start: cursor, end: s });
    segments.push({ kind: interval.kind, start: s, end: e });
    cursor = Math.max(cursor, e);
  }
  if (cursor < b) segments.push({ kind: "closed", start: cursor, end: b });
  return segments;
}

function offsetMinutes(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  const truncated = Math.floor(date.getTime() / 60000) * 60000;
  return Math.round((asUtc - truncated) / 60000);
}

/** "10h 30m behind", "Same time" */
export function relativeOffsetLabel(date: Date, timeZone: string, localTimeZone: string): string {
  const diff = offsetMinutes(date, timeZone) - offsetMinutes(date, localTimeZone);
  if (diff === 0) return "Same time";
  const abs = Math.abs(diff);
  const text = abs % 60 ? `${Math.floor(abs / 60)}h ${abs % 60}m` : `${abs / 60}h`;
  return `${text} ${diff < 0 ? "behind" : "ahead"}`;
}

function hourTickLabel(hour: number, hourFormat: HourFormat): string {
  const twelve = hourFormat === "12h" || (hourFormat === "system" && usesTwelveHourClock());
  if (!twelve) return `${String(hour).padStart(2, "0")}:00`;
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${hour < 12 ? "am" : "pm"}`;
}

let twelveHourCache: boolean | undefined;
function usesTwelveHourClock(): boolean {
  if (twelveHourCache === undefined) {
    twelveHourCache = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 === true;
  }
  return twelveHourCache;
}

/** Start and end of the calendar day containing `now` in `timeZone` (23 or 25 hours on DST days). */
export function dayBounds(now: Date, timeZone: string): { start: Date; end: Date } {
  const today = toCalendarDate(now, timeZone);
  return {
    start: zonedTimeToDate(today, 0, 0, timeZone),
    end: zonedTimeToDate(addDays(today, 1), 0, 0, timeZone),
  };
}

/** Badge color when the timeline shows a time other than now. */
const PREVIEW_COLOR = "#F29B38";

// ---------- grid: the design's timeline, rows on one 24-hour axis in the user's day ----------

export interface GridRow {
  label: string;
  intervals: SessionInterval[];
  /** A holiday at the selected instant. Adjacent trading days may still overlap the viewer’s day. */
  holiday?: string;
}

export interface GridOptions {
  rows: GridRow[];
  now: Date;
  localTimeZone: string;
  appearance: Appearance;
  hourFormat: HourFormat;
  width?: number;
  /** Hour labels and gridlines on top, and a time badge on the now-line. */
  axis?: boolean;
  /** Regular open and close times under a single row. */
  marks?: boolean;
  legend?: boolean;
  /** Colors the badge to show the timeline is at a time other than now. */
  preview?: boolean;
}

const GRID_LEGEND: [StatusKind, string][] = [
  ["overnight", "Overnight"],
  ["pre", "Pre-market"],
  ["regular", "Regular"],
  ["post", "After-hours"],
  ["closed", "Closed"],
];

export function renderGrid(options: GridOptions): string {
  const { rows, now, localTimeZone, appearance, hourFormat } = options;
  const theme = THEMES[appearance];
  const W = options.width ?? 560;
  const labelW = 64;
  const x0 = labelW;
  const x1 = W - 4;
  const barH = 10;
  const rowH = 28;
  const top = options.axis ? 40 : 8;
  const marksH = options.marks ? 20 : 0;
  const rowsBottom = top + rows.length * rowH - (rowH - barH);
  const legendY = rowsBottom + marksH + 24;
  const H = options.legend ? legendY + 8 : rowsBottom + marksH + 8;

  const { start, end } = dayBounds(now, localTimeZone);
  const span = end.getTime() - start.getTime();
  const x = (t: number) => x0 + ((t - start.getTime()) / span) * (x1 - x0);
  const t = now.getTime();
  const nx = x(t);
  const clock = options.axis && rows.length ? formatClock(now, hourFormat, localTimeZone) : "";
  // Reserve the full hour width so the badge stays stable as the clock passes 10.
  const badgeW = clock.length > 5 ? 90 : 66;
  const badgeLeft = Math.max(x0, Math.min(nx - badgeW / 2, x1 - badgeW));
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">`,
  ];

  if (options.axis) {
    const today = toCalendarDate(now, localTimeZone);
    const ticks = [0, 6, 12, 18].map((hour) => ({
      hour,
      t: zonedTimeToDate(today, hour, 0, localTimeZone).getTime(),
    }));
    ticks.push({ hour: 24, t: end.getTime() });
    for (const tick of ticks) {
      const tx = x(tick.t).toFixed(1);
      const anchor = tick.hour === 24 ? "end" : tick.hour === 0 ? "start" : "middle";
      parts.push(
        `<rect x="${Number(tx) - 0.5}" y="${top - 8}" width="1" height="${rowsBottom - top + 16}" fill="${theme.text}" fill-opacity="0.06"/>`,
      );
      // Keep the gridline, but omit labels that would peek out from behind the clock.
      const label =
        tick.hour === 24
          ? hourTickLabel(0, hourFormat).replace("00:00", "24:00")
          : hourTickLabel(tick.hour, hourFormat);
      const labelW = label.length * 6;
      const left = Number(tx) - (anchor === "start" ? 0 : anchor === "end" ? labelW : labelW / 2);
      if (clock && left < badgeLeft + badgeW + 5 && left + labelW > badgeLeft - 5) continue;
      parts.push(
        `<text x="${tx}" y="17.5" font-size="10" text-anchor="${anchor}" fill="${theme.muted}">${esc(label)}</text>`,
      );
    }
  }

  rows.forEach((row, i) => {
    const y = top + i * rowH;
    parts.push(
      `<text x="0" y="${y + barH - 0.5}" font-size="12" font-weight="500" fill="${theme.text}">${esc(row.label)}</text>`,
    );
    if (row.holiday && row.intervals.length === 0) {
      parts.push(
        `<rect x="${x0 + 1.5}" y="${y}" width="${x1 - x0 - 3}" height="${barH}" rx="${barH / 2}" fill="${theme.text}" fill-opacity="0.06" stroke="${theme.text}" stroke-opacity="0.25" stroke-dasharray="3 3"/>`,
        `<text x="${(x0 + x1) / 2}" y="${y + barH - 1.5}" font-size="9" text-anchor="middle" fill="${theme.muted}">Holiday · ${esc(row.holiday)}</text>`,
      );
      return;
    }
    for (const segment of segmentsFor(row.intervals, start, end)) {
      let a = x(segment.start) + 1.5;
      let b = x(segment.end) - 1.5;
      if (b - a < 4) {
        const mid = (a + b) / 2;
        a = mid - 2;
        b = mid + 2;
      }
      const fill = segment.kind === "closed" ? theme.closed : SESSION_COLORS[segment.kind];
      const past = segment.end <= t && segment.kind !== "closed";
      parts.push(
        `<rect x="${a.toFixed(1)}" y="${y}" width="${(b - a).toFixed(1)}" height="${barH}" rx="${barH / 2}" fill="${fill}" fill-opacity="${past ? 0.45 : 1}"/>`,
      );
    }
    if (options.marks) {
      // Each regular open and close that falls inside the day, not the day's own edges.
      const marks = row.intervals
        .filter((iv) => iv.kind === "regular")
        .flatMap((iv) => [iv.start.getTime(), iv.end.getTime()])
        .filter((m) => m > start.getTime() && m < end.getTime())
        .sort((a, b) => a - b);
      let lastX = -Infinity;
      for (const m of marks) {
        const mx = Math.min(Math.max(x(m), x0 + 14), x1 - 14);
        if (mx - lastX < 48) continue;
        lastX = mx;
        parts.push(
          `<text x="${mx.toFixed(1)}" y="${y + barH + 16}" font-size="10" text-anchor="middle" fill="${theme.muted}">${esc(formatClock(new Date(m), hourFormat, localTimeZone))}</text>`,
        );
      }
    }
  });

  if (rows.length > 0) {
    const marker = options.preview ? PREVIEW_COLOR : theme.now;
    const markerTop = clock ? 31 : top - 6;
    parts.push(
      `<rect x="${(nx - 1).toFixed(1)}" y="${markerTop}" width="2" height="${rowsBottom + 6 - markerTop}" rx="1" fill="${marker}"/>`,
    );
    if (clock) {
      const ink = options.preview || appearance === "dark" ? "#111111" : "#FFFFFF";
      parts.push(
        `<rect x="${badgeLeft.toFixed(1)}" y="1" width="${badgeW}" height="26" rx="13" fill="${marker}"/>`,
        `<text x="${(badgeLeft + badgeW / 2).toFixed(1)}" y="19" font-size="15" font-weight="700" style="font-variant-numeric:tabular-nums" text-anchor="middle" fill="${ink}">${esc(clock)}</text>`,
      );
    }
  }

  if (options.legend) {
    let lx = x0;
    for (const [kind, label] of GRID_LEGEND) {
      const fill = kind === "closed" ? theme.closed : SESSION_COLORS[kind];
      parts.push(
        `<circle cx="${lx + 4}" cy="${legendY - 3.5}" r="4" fill="${fill}"/>`,
        `<text x="${lx + 12}" y="${legendY}" font-size="10" fill="${theme.muted}">${label}</text>`,
      );
      lx += 22 + label.length * 5.6;
    }
  }

  parts.push(`</svg>`);
  return parts.join("");
}
