import { dateKey, shiftDay, weekStart, type Entry } from "daily-karte";

export const MINUTE = 60_000;
export const COMPACT_WEEK_DAYS = 3;
export const MAX_DURATION = 1440 * MINUTE;
export type ChartRecord = Pick<Entry, "id" | "cardId" | "name" | "icon" | "color" | "start" | "end">;
export type Identity = Pick<ChartRecord, "name" | "icon" | "color"> & { key: string };
export type Span = { activity: Identity; start: number; end: number };
export type Point = { activity: Identity; end: number };
export type Amount = Identity & { ms: number };
export type Layer = {
  start: number;
  end: number;
  activity: Identity | null;
  state: "recorded" | "overlap" | "gap" | "future";
};
export type Hour = {
  start: number;
  end: number;
  clock: string;
  endClock: string;
  layers: Layer[];
  dominant?: Identity;
  amounts: Amount[];
  logged: number;
  untimed: Point[];
  state: "elapsed" | "current" | "future";
};
export const otherKey = "activity:other";
type Bucket = Amount & { members?: Amount[] };
function identity(entry: ChartRecord): Identity {
  return {
    key: JSON.stringify([entry.cardId, entry.name, entry.icon, entry.color]),
    name: entry.name,
    icon: entry.icon,
    color: entry.color,
  };
}
export function localMidnight(key: string) {
  return new Date(`${shiftDay(key, 0)}T00:00:00`).getTime();
}
export const shortDay = (day: string) =>
  new Intl.DateTimeFormat("en", { weekday: "short" }).format(new Date(day + "T12:00:00"));
export const chartDate = (day: string) =>
  new Intl.DateTimeFormat("en", { day: "numeric", month: "short" }).format(new Date(day + "T12:00:00"));
export const miniDuration = (ms: number) => {
  if (ms > 0 && ms < MINUTE / 2) return "<1m";
  const n = Math.round(ms / MINUTE),
    h = Math.floor(n / 60),
    m = n % 60;
  return h ? h + "h" + (m ? String(m).padStart(2, "0") : "") : m + "m";
};
export const share = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) + "%" : "—");
export function periodBounds(now: number, period: "day" | "week" | "recent") {
  const key = dateKey(now);
  return {
    from: localMidnight(
      period === "day" ? key : period === "recent" ? shiftDay(key, 1 - COMPACT_WEEK_DAYS) : weekStart(key),
    ),
    through: now,
  };
}
function orderedAmounts(spans: readonly Span[]): Amount[] {
  const groups = new Map<string, Amount>();
  for (const s of spans) {
    const amount = groups.get(s.activity.key) ?? { ...s.activity, ms: 0 };
    amount.ms += s.end - s.start;
    groups.set(amount.key, amount);
  }
  return [...groups.values()].sort((a, b) => b.ms - a.ms || a.key.localeCompare(b.key));
}
export function hourLayers(spans: readonly Span[], start: number, end: number, through: number): Layer[] {
  const cuts = [
    start,
    end,
    Math.max(start, Math.min(end, through)),
    ...spans.flatMap((s) => (s.end > start && s.start < end ? [Math.max(start, s.start), Math.min(end, s.end)] : [])),
  ];
  const boundaries = [...new Set(cuts)].sort((a, b) => a - b);
  return boundaries.slice(0, -1).map((lo, i) => {
    const hi = boundaries[i + 1];
    const active = spans.filter((s) => s.start < hi && s.end > lo);
    const state = lo >= through ? "future" : active.length > 1 ? "overlap" : active.length === 1 ? "recorded" : "gap";
    return { start: lo, end: hi, activity: state === "recorded" ? active[0].activity : null, state };
  });
}
export function localHourEdges(start: number, end: number) {
  const marks = [start];
  // Step by actual minutes. This naturally sees both repeated DST hours, and
  // keeps boundaries of half-hour DST changes even if the local minute is :30.
  let offset = new Date(start).getTimezoneOffset();
  for (let t = start + MINUTE; t < end; t += MINUTE) {
    const d = new Date(t),
      next = d.getTimezoneOffset();
    if (d.getMinutes() === 0 || next !== offset) marks.push(t);
    offset = next;
  }
  return [...marks, end];
}
const sumSpans = (spans: readonly Span[]) => spans.reduce((sum, s) => sum + s.end - s.start, 0);
function overlapCoverage(spans: readonly Span[]) {
  let past = -Infinity,
    total = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    total += Math.max(0, s.end - Math.max(s.start, past));
    past = Math.max(past, s.end);
  }
  return total;
}
function chartDay(entries: readonly ChartRecord[], date: string, now: number, from: number, to: number) {
  const through = Math.max(from, Math.min(now, to));
  const spans: Span[] = [],
    points: Point[] = [];
  for (const record of entries) {
    // A future-dated record is not a completed activity and cannot fill today's chart.
    if (record.end > now) continue;
    if (record.start === null) {
      if (record.end >= from && record.end < to) points.push({ activity: identity(record), end: record.end });
    } else if (record.end > from && record.start < through) {
      const start = Math.max(from, record.start),
        end = Math.min(through, record.end);
      if (end > start) spans.push({ activity: identity(record), start, end });
    }
  }
  const midnight = localMidnight(shiftDay(date, 1));
  const clockChange = (midnight - localMidnight(date)) / MINUTE !== 1440;
  const formatter = new Intl.DateTimeFormat("en", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    ...(clockChange ? { timeZoneName: "short" } : {}),
  });
  const displayClock = (t: number) => (t === midnight ? "24:00" : formatter.format(t));
  const edges = localHourEdges(from, to);
  const hours: Hour[] = edges.slice(0, -1).map((start, i) => {
    const end = edges[i + 1];
    const local = spans
      .filter((s) => s.end > start && s.start < end)
      .map((s) => ({ ...s, start: Math.max(s.start, start), end: Math.min(s.end, end) }));
    const amounts = orderedAmounts(local);
    return {
      start,
      end,
      clock: displayClock(start),
      endClock: displayClock(end),
      layers: hourLayers(local, start, end, through),
      dominant: amounts[0],
      amounts,
      logged: sumSpans(local),
      untimed: points.filter((p) => p.end >= start && p.end < end),
      state: start >= through ? "future" : end > through ? "current" : "elapsed",
    };
  });
  const hour0 = new Date(from).getHours();
  const begin = hour0 - (hour0 % 4);
  const bands = Array.from({ length: 6 - begin / 4 }, (_, i) => i * 4 + begin).flatMap((hour) => {
    const row = hours.filter((h) => Math.floor(new Date(h.start).getHours() / 4) * 4 === hour);
    if (!row.length) return [];
    return [
      {
        label: String(hour).padStart(2, "0") + "–" + String(hour + 4).padStart(2, "0"),
        start: row[0].start,
        end: row.at(-1)!.end,
        hours: row,
        logged: row.reduce((s, h) => s + h.logged, 0),
        records:
          spans.filter((s) => s.start < row.at(-1)!.end && s.end > row[0].start).length +
          row.reduce((s, h) => s + h.untimed.length, 0),
      },
    ];
  });
  return {
    date,
    from,
    to,
    through,
    spans,
    points,
    hours,
    bands,
    logged: sumSpans(spans),
    coverage: overlapCoverage(spans),
    amounts: orderedAmounts(spans),
    displayClock,
  };
}
export type DayView = ReturnType<typeof chartDay>;
export type Band = DayView["bands"][number];
export type WeekDay =
  { date: string; state: "future" } | { date: string; state: "elapsed" | "current"; value: DayView };
export function buildViews(entries: readonly ChartRecord[], now: number) {
  const date = dateKey(now);
  const firstDay = weekStart(date);
  const week: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(firstDay, i);
    if (day > date) return { date: day, state: "future" };
    return {
      date: day,
      state: day === date ? "current" : "elapsed",
      value: chartDay(entries, day, now, localMidnight(day), localMidnight(shiftDay(day, 1))),
    };
  });
  const today =
    week.find((d): d is Extract<WeekDay, { value: DayView }> => d.date === date && d.state !== "future")?.value ??
    chartDay(entries, date, now, localMidnight(date), localMidnight(shiftDay(date, 1)));
  const observed = week.flatMap((d) => (d.state === "future" ? [] : [d.value]));
  const weekLogged = observed.reduce((n, d) => n + d.logged, 0);
  const weekUntimed = observed.reduce((n, d) => n + d.points.length, 0);
  const weekAmounts = orderedAmounts(observed.flatMap((d) => d.spans));
  const high = Math.max(0, ...observed.map((d) => d.logged));
  const unit = 2 * 60 * MINUTE;
  const weekCeiling = Math.max(unit, Math.ceil(high / unit) * unit);
  const recent = Array.from({ length: COMPACT_WEEK_DAYS }, (_, i) => i - (COMPACT_WEEK_DAYS - 1)).map(
    (delta): Extract<WeekDay, { value: DayView }> => {
      const d = shiftDay(date, delta);
      const cached = week.find((item) => item.date === d && item.state !== "future");
      if (cached && cached.state !== "future") return cached;
      return {
        date: d,
        state: d === date ? "current" : "elapsed",
        value: chartDay(entries, d, now, localMidnight(d), localMidnight(shiftDay(d, 1))),
      };
    },
  );
  const recentAmounts = orderedAmounts(recent.flatMap((d) => d.value.spans));
  const recentCeiling = Math.max(unit, Math.ceil(Math.max(...recent.map((d) => d.value.logged)) / unit) * unit);
  return {
    today,
    week,
    firstDay,
    weekLogged,
    weekUntimed,
    weekAmounts,
    weekCeiling,
    recent,
    recentAmounts,
    recentCeiling,
  };
}
export type ActivityViews = ReturnType<typeof buildViews>;
// The remaining categories still count in the denominator even though a
// compact card only has room for three. Rank before rounding the shares.
export function overviewRanks(day: Pick<DayView, "amounts" | "logged">) {
  return [...day.amounts]
    .filter((a) => a.ms > 0)
    .sort((a, b) => b.ms - a.ms || a.key.localeCompare(b.key))
    .slice(0, 3)
    .map((a) => ({ ...a, percent: share(a.ms, day.logged) }));
}
export function topBuckets(amounts: readonly Amount[], max = 8): Bucket[] {
  if (amounts.length <= max) return [...amounts];
  const rest = amounts.slice(max - 1);
  return [
    ...amounts.slice(0, max - 1),
    {
      key: otherKey,
      name: "Other",
      icon: "other",
      color: "rose",
      ms: rest.reduce((n, a) => n + a.ms, 0),
      members: rest,
    },
  ];
}
export function dayBuckets(amounts: readonly Amount[], buckets: readonly Bucket[]): Bucket[] {
  const values = new Map(amounts.map((a) => [a.key, a.ms]));
  return buckets
    .map((b) => ({
      ...b,
      ms: b.members ? b.members.reduce((n, m) => n + (values.get(m.key) ?? 0), 0) : (values.get(b.key) ?? 0),
    }))
    .filter((b) => b.ms > 0);
}
// Native List.Rows shows 3/6/9 items at quarter/half/wide. Put the current
// band and latest recorded band on the first page, while retaining every band.
export function prioritizedBands(day: DayView): Band[] {
  const elapsed = day.bands.filter((b) => b.end <= day.through);
  const current = day.bands.find((b) => b.start <= day.through && b.end > day.through);
  const recentlyUsed = [...elapsed.filter((b) => b.records)].reverse();
  return [...new Set([...(current ? [current] : []), ...recentlyUsed, ...elapsed.slice().reverse(), ...day.bands])];
}
