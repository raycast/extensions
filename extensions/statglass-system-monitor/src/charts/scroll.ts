// Pure chart geometry, kept free of @raycast/api so it can be tested outside a launcher.

export type Reading = { at: number; value: number };

/**
 * Places readings by their own time on a clock that runs `lagMs` behind now.
 * The newest reading waits just past the right edge and slides in at a steady speed, so nothing already drawn ever
 * moves right or jumps, even when readings arrive unevenly (as they do over SSH).
 */
export function place(readings: Reading[], now: number, width: number, windowMs: number, lagMs: number): number[] {
  const edge = now - lagMs;
  return readings.map((r) => width - ((edge - r.at) / windowMs) * width);
}

/** Tenths of a pixel, without the leading zero: "-.3". */
const short = (tenths: number) => String(tenths / 10).replace(/^(-?)0\./, "$1.");

/**
 * A smooth line through the points that never rises above or dips below the readings it joins. Written as short steps from
 * point to point: lines are the part of a picture that grows with time.
 */
export function smoothPath(points: [number, number][]): string {
  const n = points.length;
  if (!n) return "";
  const f = (v: number) => v.toFixed(2);
  let d = `M${f(points[0][0])} ${f(points[0][1])}`;
  // Where the written line is. Each step starts from there, so rounding never adds up.
  let [px, py] = points[0].map((v) => Math.round(v * 100) / 100);
  if (n === 1) return d;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(Math.max(1e-6, points[i + 1][0] - points[i][0]));
    slope.push((points[i + 1][1] - points[i][1]) / dx[i]);
  }
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const a = slope[i - 1];
    const b = slope[i];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const h = dx[i] / 3;
    const to = (x: number, y: number) => [Math.round((x - px) * 10), Math.round((y - py) * 10)];
    const end = to(x1, y1);
    d += `c${[...to(x0 + h, y0 + tangent[i] * h), ...to(x1 - h, y1 - tangent[i + 1] * h), ...end].map(short).join(" ")}`;
    px += end[0] / 10;
    py += end[1] / 10;
  }
  return d;
}
