// A line over time that can glide without jumping. Pure: the caller passes the clock.
import type { Glide } from "./card";
import { type Reading as Point, place, smoothPath } from "./scroll";
import { f, text } from "./svg";
import type { ChartTheme } from "./theme";

export type Series = { points: Point[]; color: string; dashed?: boolean };

export type TimelineOpts = {
  /** Unique within one SVG. */
  id: string;
  windowMs: number;
  /** How far the picture runs behind, so the next reading is known before it slides into view. */
  lagMs: number;
  /** The top of the scale. A function while it can ease to a new one. */
  max: number | ((now: number) => number);
  settled?: (now: number) => boolean;
  /** Values to mark with a line and a label, such as 50 and 100. */
  marks: { value: number; label: string }[];
  /** "60 seconds ago". The right end is always "Now". */
  startLabel: string;
};

const LABEL_H = 16;

export function timeline(
  t: ChartTheme,
  x: number,
  y: number,
  w: number,
  h: number,
  series: Series[],
  o: TimelineOpts,
): Glide {
  const gutter = Math.max(0, ...o.marks.map((m) => m.label.length * 6 + 8));
  const pw = w - gutter;
  const ph = h - LABEL_H;
  const top = (now: number) => (typeof o.max === "function" ? o.max(now) : o.max) || 1;
  const Y = (v: number, max: number) => y + ph - (Math.max(0, Math.min(max, v)) / max) * ph;
  return {
    clip: o.id,
    pxPerMs: pw / o.windowMs,
    settled: o.settled ?? (() => true),
    fixed: (now) => {
      const max = top(now);
      const marks = o.marks
        .map((m) => {
          const my = Y(m.value, max);
          return `<line x1="${f(x)}" y1="${f(my)}" x2="${f(x + pw)}" y2="${f(my)}" stroke="${t.hairline}"/>${text(x + w, my + 4, m.label, { size: 11, fill: t.muted, anchor: "end" })}`;
        })
        .join("");
      return `<defs><clipPath id="${o.id}"><rect x="${f(x)}" y="${f(y - 3)}" width="${f(pw)}" height="${f(ph + 3)}"/></clipPath></defs>
<line x1="${f(x)}" y1="${f(y + ph)}" x2="${f(x + pw)}" y2="${f(y + ph)}" stroke="${t.faint}"/>${marks}
${text(x, y + h, o.startLabel, { size: 11, fill: t.muted })}${text(x + pw, y + h, "Now", { size: 11, fill: t.muted, anchor: "end" })}`;
    },
    lines: (now) => {
      const max = top(now);
      return series
        .map((s, i) => {
          const xs = place(s.points, now, pw, o.windowMs, o.lagMs);
          const pts = s.points.map((p, k): [number, number] => [x + xs[k], Y(p.value, max)]);
          if (pts.length < 2) return "";
          const d = smoothPath(pts);
          // Only a single series is filled: overlapping fills would mix into colors that mean nothing.
          const area =
            series.length === 1
              ? `<path d="${d}L${f(pts[pts.length - 1][0])} ${f(y + ph)}L${f(pts[0][0])} ${f(y + ph)}Z" fill="url(#accentFade)"/>`
              : "";
          return `${area}<path data-series="${i}" d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${s.dashed ? ' stroke-dasharray="5 4"' : ""}/>`;
        })
        .join("");
    },
  };
}
