// Renders the History panel (stat tiles + time-series chart) as a standalone SVG string.
// Pure module: no Raycast imports, so it can be rendered and inspected outside Raycast.

import { formatCount, formatRatio, splitBytes } from "./format";
import type { ChartData, ChartSeries, HistoryStats, Unit } from "./history";

export type Appearance = "light" | "dark";

interface Theme {
  text: string;
  secondary: string;
  grid: string;
  axis: string;
}

const THEMES: Record<Appearance, Theme> = {
  light: { text: "#1f2328", secondary: "#59636e", grid: "#e6e8eb", axis: "#c4c9cf" },
  dark: { text: "#f2f2f2", secondary: "#a3a3a3", grid: "#333333", axis: "#4a4a4a" },
};

// slskd's Semantic UI colors for the stat tiles (same in both appearances, like the series colors).
const TILE_COLORS = {
  download: "#2185d0",
  upload: "#21ba45",
  ratio: { good: "#21ba45", warning: "#fbbd08", critical: "#db2828", none: "#767676" },
};

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', Helvetica, Arial, sans-serif";

const WIDTH = 1000;
const TILE_TOP = 0;
const PLOT = { left: 96, right: WIDTH - 24, top: 160, bottom: 420 };
const X_LABEL_Y = PLOT.bottom + 28;
const LEGEND_Y = PLOT.bottom + 72;

export interface HistorySvgInput {
  stats: HistoryStats;
  chart: ChartData;
  appearance: Appearance;
  /** Range length in milliseconds; picks the x-axis label format. Defaults to the data's span. */
  spanMs?: number;
}

export function renderHistorySvg({ stats, chart, appearance, spanMs }: HistorySvgInput): string {
  const theme = THEMES[appearance];
  // Always labeled: several slskd series colors fall below 3:1 contrast, so identity can't rest on color alone.
  const showLegend = chart.series.length > 0;
  const height = showLegend ? LEGEND_Y + 20 : X_LABEL_Y + 16;

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="${FONT}">`,
    renderTiles(stats, theme),
    renderPlot(chart, theme, spanMs),
    showLegend ? renderLegend(chart.series, theme) : "",
    "</svg>",
  ];
  return parts.join("");
}

/** The SVG as a data URI usable in Raycast markdown. */
export function svgDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

// ---------------------------------------------------------------------------
// Stat tiles
// ---------------------------------------------------------------------------

function renderTiles(stats: HistoryStats, theme: Theme): string {
  const down = splitBytes(stats.downloadedBytes);
  const up = splitBytes(stats.uploadedBytes);
  const ratio = stats.shareRatio;
  const ratioColor =
    ratio === undefined
      ? TILE_COLORS.ratio.none
      : ratio > 0.66
        ? TILE_COLORS.ratio.good
        : ratio >= 0.33
          ? TILE_COLORS.ratio.warning
          : TILE_COLORS.ratio.critical;

  const tiles = [
    {
      glyph: "↓",
      glyphColor: TILE_COLORS.download,
      value: down.value,
      unit: down.unit,
      label: `DOWNLOADED · ${formatCount(stats.downloadedFiles)} ${plural(stats.downloadedFiles, "FILE")}`,
    },
    {
      glyph: "↑",
      glyphColor: TILE_COLORS.upload,
      value: up.value,
      unit: up.unit,
      label: `UPLOADED · ${formatCount(stats.uploadedFiles)} ${plural(stats.uploadedFiles, "FILE")}`,
    },
    { glyph: "●", glyphColor: ratioColor, value: formatRatio(ratio), unit: "", label: "SHARE RATIO (↑/↓)" },
    { glyph: "", glyphColor: theme.text, value: formatCount(stats.distinctPeers), unit: "", label: "DISTINCT PEERS" },
  ];

  const tileWidth = WIDTH / tiles.length;
  return tiles
    .map((tile, index) => {
      const cx = tileWidth * index + tileWidth / 2;
      const glyph = tile.glyph
        ? `<tspan fill="${tile.glyphColor}" font-size="${tile.glyph === "●" ? 30 : 44}" dy="${tile.glyph === "●" ? -6 : 0}">${tile.glyph}</tspan><tspan dx="6" dy="${tile.glyph === "●" ? 6 : 0}">`
        : "<tspan>";
      const unit = tile.unit
        ? `<tspan font-size="28" font-weight="500" fill="${theme.secondary}" dx="4">${tile.unit}</tspan>`
        : "";
      return [
        `<text x="${cx}" y="${TILE_TOP + 62}" text-anchor="middle" font-size="56" font-weight="600" fill="${theme.text}">${glyph}${escape(tile.value)}</tspan>${unit}</text>`,
        `<text x="${cx}" y="${TILE_TOP + 100}" text-anchor="middle" font-size="16" font-weight="600" letter-spacing="0.4" fill="${theme.secondary}">${escape(tile.label)}</text>`,
      ].join("");
    })
    .join("");
}

function plural(count: number, word: string): string {
  return count === 1 ? word : `${word}S`;
}

// ---------------------------------------------------------------------------
// Plot
// ---------------------------------------------------------------------------

function renderPlot(chart: ChartData, theme: Theme, spanMs?: number): string {
  const { times, series, unit } = chart;
  const values = series.flatMap((s) => s.values).filter((v): v is number => v !== null && Number.isFinite(v));
  const max = values.length > 0 ? Math.max(...values) : 0;
  const ticks = yTicks(max, unit);
  const top = ticks[ticks.length - 1].value || 1;

  const plotWidth = PLOT.right - PLOT.left;
  const plotHeight = PLOT.bottom - PLOT.top;
  const t0 = times[0]?.getTime() ?? 0;
  const t1 = times[times.length - 1]?.getTime() ?? 0;
  const x = (index: number) =>
    times.length <= 1 ? PLOT.left + plotWidth / 2 : PLOT.left + ((times[index].getTime() - t0) / (t1 - t0)) * plotWidth;
  const y = (value: number) => PLOT.bottom - (Math.max(0, value) / top) * plotHeight;

  const out: string[] = [];

  // Horizontal gridlines with y labels.
  for (const tick of ticks) {
    const ty = round(y(tick.value));
    out.push(
      `<line x1="${PLOT.left}" x2="${PLOT.right}" y1="${ty}" y2="${ty}" stroke="${tick.value === 0 ? theme.axis : theme.grid}" stroke-width="1"/>`,
      `<text x="${PLOT.left - 12}" y="${ty + 5}" text-anchor="end" font-size="15" fill="${theme.secondary}" style="font-variant-numeric: tabular-nums">${escape(tick.label)}</text>`,
    );
  }

  // X labels.
  const span = spanMs ?? t1 - t0;
  for (const index of xTickIndices(times)) {
    const label = formatTime(times[index], span);
    const tx = round(x(index));
    const anchor =
      times.length > 1 && index === 0 ? "start" : index === times.length - 1 && times.length > 1 ? "end" : "middle";
    out.push(
      `<line x1="${tx}" x2="${tx}" y1="${PLOT.bottom}" y2="${PLOT.bottom + 6}" stroke="${theme.axis}" stroke-width="1"/>`,
      `<text x="${tx}" y="${X_LABEL_Y}" text-anchor="${anchor}" font-size="15" fill="${theme.secondary}">${escape(label)}</text>`,
    );
  }

  // Areas first, then lines on top so no fill covers a line.
  const segmentsBySeries = series.map((s) => toSegments(s.values, x, y));
  series.forEach((s, i) => {
    const color = s.color;
    for (const segment of segmentsBySeries[i]) {
      if (segment.length < 2) continue;
      const line = monotonePath(segment);
      const first = segment[0];
      const last = segment[segment.length - 1];
      out.push(
        `<path d="${line} L${round(last.x)},${PLOT.bottom} L${round(first.x)},${PLOT.bottom} Z" fill="${color}" fill-opacity="0.12" stroke="none"/>`,
      );
    }
  });
  series.forEach((s, i) => {
    const color = s.color;
    for (const segment of segmentsBySeries[i]) {
      if (segment.length === 1) {
        out.push(`<circle cx="${round(segment[0].x)}" cy="${round(segment[0].y)}" r="4" fill="${color}"/>`);
      } else {
        out.push(
          `<path d="${monotonePath(segment)}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
        );
      }
    }
  });

  if (max === 0) {
    out.push(
      `<text x="${PLOT.left + plotWidth / 2}" y="${PLOT.top + plotHeight / 2}" text-anchor="middle" font-size="18" fill="${theme.secondary}">No transfers in this period</text>`,
    );
  }

  return out.join("");
}

function renderLegend(series: ChartSeries[], theme: Theme): string {
  const itemWidths = series.map((s) => 28 + s.name.length * 8.6 + 28);
  const total = itemWidths.reduce((sum, w) => sum + w, 0);
  let cursor = WIDTH / 2 - total / 2;
  return series
    .map((s, i) => {
      const x0 = cursor;
      cursor += itemWidths[i];
      return (
        `<line x1="${round(x0)}" x2="${round(x0 + 20)}" y1="${LEGEND_Y - 5}" y2="${LEGEND_Y - 5}" stroke="${s.color}" stroke-width="3" stroke-linecap="round"/>` +
        `<text x="${round(x0 + 28)}" y="${LEGEND_Y}" font-size="16" fill="${theme.text}">${escape(s.name)}</text>`
      );
    })
    .join("");
}

// ---------------------------------------------------------------------------
// Scales & ticks
// ---------------------------------------------------------------------------

interface Tick {
  value: number;
  label: string;
}

/** Up to ~4 intervals of clean numbers in the metric's unit, always starting at 0. */
export function yTicks(max: number, unit: Unit): Tick[] {
  if (!(max > 0)) return [{ value: 0, label: `0${zeroSuffix(unit)}` }];
  const { scale, suffix } = unitScale(max, unit);
  const step = niceStep(max / scale, unit === "count" ? 1 : 0);
  const count = Math.max(1, Math.ceil(max / scale / step - 1e-9));
  const ticks: Tick[] = [];
  for (let i = 0; i <= count; i++) {
    const scaled = round(i * step, 6);
    ticks.push({
      value: scaled * scale,
      label: i === 0 && unit !== "ratio" ? `0${zeroSuffix(unit)}` : `${trim(scaled)}${suffix}`,
    });
  }
  return ticks;
}

function zeroSuffix(unit: Unit): string {
  switch (unit) {
    case "bytes":
      return " B";
    case "speed":
      return " B/s";
    case "seconds":
      return "s";
    case "percent":
      return "%";
    default:
      return "";
  }
}

function unitScale(max: number, unit: Unit): { scale: number; suffix: string } {
  if (unit === "bytes" || unit === "speed") {
    const { unit: label } = splitBytes(max);
    const exponent = ["B", "KB", "MB", "GB", "TB", "PB"].indexOf(label);
    return { scale: 1024 ** Math.max(0, exponent), suffix: ` ${label}${unit === "speed" ? "/s" : ""}` };
  }
  if (unit === "seconds") {
    if (max >= 7200) return { scale: 3600, suffix: "h" };
    if (max >= 120) return { scale: 60, suffix: "m" };
    return { scale: 1, suffix: "s" };
  }
  if (unit === "percent") return { scale: 1, suffix: "%" };
  return { scale: 1, suffix: "" };
}

function niceStep(max: number, minimum: number): number {
  if (!(max > 0)) return Math.max(minimum, 1);
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return Math.max(minimum, nice * magnitude);
}

/** About eight evenly spaced bucket indices, always including the first and last. */
function xTickIndices(times: Date[]): number[] {
  if (times.length === 0) return [];
  if (times.length === 1) return [0];
  const intervals = Math.min(8, times.length - 1);
  const indices = new Set<number>();
  for (let i = 0; i <= intervals; i++) indices.add(Math.round((i * (times.length - 1)) / intervals));
  return [...indices];
}

const DAY = 86_400_000;

function formatTime(date: Date, spanMs: number): string {
  if (spanMs <= 2 * DAY) return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (spanMs <= 400 * DAY) return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

interface Point {
  x: number;
  y: number;
}

/** Splits a series into continuous runs, breaking at null values. */
function toSegments(values: (number | null)[], x: (i: number) => number, y: (v: number) => number): Point[][] {
  const segments: Point[][] = [];
  let current: Point[] = [];
  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      current.push({ x: x(index), y: y(value) });
    }
  });
  if (current.length) segments.push(current);
  return segments;
}

/** Monotone cubic interpolation (Fritsch–Carlson, as d3.curveMonotoneX): smooth without overshooting. */
function monotonePath(points: Point[]): string {
  const n = points.length;
  if (n === 2) return `M${round(points[0].x)},${round(points[0].y)} L${round(points[1].x)},${round(points[1].y)}`;

  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    slopes.push(dx === 0 ? 0 : (points[i + 1].y - points[i].y) / dx);
  }

  const tangents: number[] = new Array(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i++) {
    const a = slopes[i - 1];
    const b = slopes[i];
    if (a * b <= 0) {
      tangents[i] = 0;
    } else {
      const h0 = points[i].x - points[i - 1].x;
      const h1 = points[i + 1].x - points[i].x;
      // Weighted harmonic mean keeps the curve monotone between points.
      tangents[i] = (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
    }
  }

  let d = `M${round(points[0].x)},${round(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = (p1.x - p0.x) / 3;
    d += ` C${round(p0.x + h)},${round(p0.y + h * tangents[i])} ${round(p1.x - h)},${round(p1.y - h * tangents[i + 1])} ${round(p1.x)},${round(p1.y)}`;
  }
  return d;
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function trim(value: number): string {
  return String(round(value, 3));
}

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
