export interface RadarSample {
  t: number;
  rssi: number | null;
  noise: number | null;
  txRate: number | null;
}

export type Trend = "better" | "worse" | "steady";

/**
 * Maps signal strength to 0-100: −90 dBm or weaker is 0, −30 dBm or stronger is 100. Null without a reading
 * (a missing reading is not a weak one).
 */
export function score(rssi: number | null): number | null {
  if (rssi === null) return null;
  return Math.round(Math.max(0, Math.min(100, ((rssi + 90) / 60) * 100)));
}

/**
 * Compares the last second (4 samples) with the second 3 seconds ago. More than 3 points apart counts as a
 * change, so normal flicker reads as steady.
 */
export function trend(samples: RadarSample[], perSecond = 4): Trend {
  // Missing readings are left out: no reading is not a weak reading.
  const known = (xs: (number | null)[]) => xs.filter((x): x is number => x !== null);
  const now = known(samples.slice(-perSecond).map((s) => score(s.rssi)));
  const then = known(samples.slice(-perSecond * 4, -perSecond * 3).map((s) => score(s.rssi)));
  if (!now.length || !then.length) return "steady";
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const diff = avg(now) - avg(then);
  if (diff > 3) return "better";
  if (diff < -3) return "worse";
  return "steady";
}

export const TREND_TEXT: Record<Trend, string> = {
  better: "Better, keep going",
  worse: "Worse, go back",
  steady: "About the same",
};

export const SPOKEN: Partial<Record<Trend, string>> = { better: "Keep going", worse: "Go back" };
