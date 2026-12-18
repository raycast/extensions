import { dateKey, shiftDay, type Entry, type WeekSummary } from "daily-karte";

export interface TimedChartPoint {
  time: number;
  value: number;
}

export interface HourlyDaySeries {
  start: number;
  end: number;
  min: number;
  max: number;
  points: TimedChartPoint[];
  peakMinutes: number;
  timedMinutes: number;
}

export interface WeeklyTotalsSeries {
  points: number[];
  min: number;
  max: number;
  referenceLine?: number;
  averageMinutes: number;
  totalMinutes: number;
  count: number;
}

export interface ActivityWeekSeriesItem {
  id: string;
  activity: WeekSummary["byActivity"][number];
  points: number[];
  min: number;
  max: number;
  todayMinutes: number;
  todayCount: number;
  mode: "minutes" | "count";
}

/**
 * The next whole local hour after `time`, found on a 15 minute grid because every time zone offset is a
 * multiple of that. A clock change can make an hour 30 or 90 minutes long, and the hour repeated when
 * clocks go back is a bucket of its own.
 */
function nextLocalHour(time: number): number {
  const step = 15 * 60_000;
  let next = time + step;
  while (new Date(next).getMinutes() !== 0) {
    next += step;
  }
  return next;
}

function localDayStart(day: string): number {
  return new Date(`${shiftDay(day, 0)}T00:00:00`).getTime();
}

export function hourlyTodaySeries(entries: Entry[], day: string, now = Date.now()): HourlyDaySeries {
  const start = localDayStart(day);
  const end = localDayStart(shiftDay(day, 1));
  const todayKey = dateKey(now);
  const cutoff = day < todayKey ? end - 1 : day > todayKey ? start : Math.min(end - 1, Math.max(start, now));

  const timedEntries = entries.filter(
    (entry): entry is Entry & { start: number; duration: number } =>
      entry.start !== null && entry.duration !== null && entry.start < end && entry.end > start,
  );

  const points: TimedChartPoint[] = [];
  let timedMinutes = 0;

  for (let hourStart = start; hourStart < end;) {
    const hourEnd = Math.min(end, nextLocalHour(hourStart));
    if (hourStart <= cutoff || points.length === 0) {
      let bucketMinutes = 0;
      for (const entry of timedEntries) {
        const overlapStart = Math.max(entry.start, hourStart);
        const overlapEnd = Math.min(entry.end, hourEnd);
        if (overlapEnd > overlapStart) {
          bucketMinutes += (overlapEnd - overlapStart) / 60_000;
        }
      }
      const rounded = Math.round(bucketMinutes * 10) / 10;
      timedMinutes += bucketMinutes;
      points.push({ time: hourStart, value: rounded });
    }
    hourStart = hourEnd;
  }

  // Widget.Charts needs at least two points to draw a line (e.g. during 00:00-00:59).
  if (points.length === 1) {
    points.push({
      time: Math.min(end - 1, Math.max(start + 60_000, cutoff)),
      value: points[0].value,
    });
  }

  const peakMinutes = Math.max(0, ...points.map((point) => point.value));
  const max = Math.max(60, Math.ceil(peakMinutes));

  return {
    start,
    end,
    min: 0,
    max,
    points,
    peakMinutes,
    timedMinutes: Math.round(timedMinutes),
  };
}

export function weeklyTotalsSeries(summary: WeekSummary, today: string): WeeklyTotalsSeries {
  const points = summary.days.map((day) => day.totalMinutes);
  const todayIndex = summary.days.findIndex((day) => day.day === today);
  const elapsedDays =
    todayIndex >= 0
      ? todayIndex + 1
      : summary.days.length > 0 && today > summary.days[summary.days.length - 1].day
        ? summary.days.length
        : 1;
  const elapsedMinutes = summary.days.slice(0, elapsedDays).reduce((sum, day) => sum + day.totalMinutes, 0);
  const averageMinutes = Math.round(elapsedMinutes / elapsedDays);
  const max = Math.max(60, ...points);
  const referenceLine = averageMinutes > 0 && averageMinutes < max ? averageMinutes : undefined;

  return {
    points,
    min: 0,
    max,
    referenceLine,
    averageMinutes,
    totalMinutes: summary.totalMinutes,
    count: summary.count,
  };
}

export function activityWeekSeries(summary: WeekSummary, today: string, maxItems = 10): ActivityWeekSeriesItem[] {
  const todayIndex = summary.days.findIndex((day) => day.day === today);
  const seen = new Map<string, number>();

  return summary.byActivity.slice(0, maxItems).map((activity) => {
    const baseKey = `activity-${encodeURIComponent(`${activity.name}|${activity.icon}|${activity.color}`)}`;
    const count = (seen.get(baseKey) ?? 0) + 1;
    seen.set(baseKey, count);
    const id = count === 1 ? baseKey : `${baseKey}-${count}`;

    const mode: "minutes" | "count" = activity.minutes > 0 ? "minutes" : "count";
    const points = activity.days.map((day) => (mode === "minutes" ? day.minutes : day.count));
    const max = mode === "minutes" ? Math.max(60, ...points) : Math.max(1, ...points);
    const todayDay = todayIndex >= 0 ? activity.days[todayIndex] : undefined;

    return {
      id,
      activity,
      points,
      min: 0,
      max,
      todayMinutes: todayDay?.minutes ?? 0,
      todayCount: todayDay?.count ?? 0,
      mode,
    };
  });
}

function formatClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatEntryTimeRange(entry: Pick<Entry, "start" | "end">): string {
  return entry.start === null ? formatClock(entry.end) : `${formatClock(entry.start)}–${formatClock(entry.end)}`;
}

export function dayTimelineItems(entries: Entry[], maxItems = 12): Entry[] {
  const chronological = [...entries].sort(
    (a, b) =>
      a.end - b.end || (a.start ?? a.end) - (b.start ?? b.end) || a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );
  return maxItems <= 0 ? [] : chronological.slice(-maxItems);
}
