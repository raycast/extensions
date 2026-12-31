import { SessionInterval } from "./schedule";

export interface OverlapSegment {
  start: Date;
  end: Date;
  /** How many markets are in regular trading during this segment. */
  count: number;
}

export interface Overlap {
  /** Segments where at least two markets are open, in order. */
  segments: OverlapSegment[];
  /** Number of markets considered. */
  total: number;
  /** The most markets open at once. */
  best: number;
  /** Segments where `best` markets are open together. */
  bestWindows: OverlapSegment[];
}

/** When the regular sessions of several markets overlap within [from, to]. */
export function computeOverlap(markets: SessionInterval[][], from: Date, to: Date): Overlap {
  const regular = markets.map((intervals) => intervals.filter((i) => i.kind === "regular"));
  const a = from.getTime();
  const b = to.getTime();

  const edges = new Set<number>([a, b]);
  for (const intervals of regular) {
    for (const interval of intervals) {
      const s = interval.start.getTime();
      const e = interval.end.getTime();
      if (s > a && s < b) edges.add(s);
      if (e > a && e < b) edges.add(e);
    }
  }
  const points = [...edges].sort((x, y) => x - y);

  const segments: OverlapSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const mid = (points[i] + points[i + 1]) / 2;
    const count = regular.filter((intervals) =>
      intervals.some((interval) => interval.start.getTime() <= mid && mid < interval.end.getTime()),
    ).length;
    if (count < 2) continue;
    const last = segments[segments.length - 1];
    if (last && last.count === count && last.end.getTime() === points[i]) {
      last.end = new Date(points[i + 1]);
    } else {
      segments.push({ start: new Date(points[i]), end: new Date(points[i + 1]), count });
    }
  }

  const best = segments.reduce((max, segment) => Math.max(max, segment.count), 0);
  return {
    segments,
    total: markets.length,
    best,
    bestWindows: segments.filter((segment) => segment.count === best),
  };
}
