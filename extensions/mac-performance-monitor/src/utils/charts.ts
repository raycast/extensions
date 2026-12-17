/**
 * Draws every chart and card as an SVG image. Each function builds the SVG markup
 * as a string and returns it as a base64 "data:" URI, which the views embed in
 * Markdown as an image.
 *
 * Every card shares one layout: a rounded background, a title at the top left,
 * and the latest value at the top right
 */

import { environment } from "@raycast/api";
import { formatBytes } from "./formatting";

const FONT = "-apple-system, BlinkMacSystemFont, sans-serif";

/** Charts draw at most this many points; longer histories are averaged down */
const MAX_CHART_POINTS = 60;

//! ------------------------------ Helpers ------------------------------

/** Escapes text for use inside SVG markup */
function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const DATA_URI_PREFIX = "data:image/svg+xml;base64,";

/** SVG markup -> base64 data URI for a Markdown image */
function svgToDataUri(svg: string): string {
  return DATA_URI_PREFIX + Buffer.from(svg).toString("base64");
}

/** A data URI from svgToDataUri -> the markup inside its outer <svg> tag */
function innerSvg(dataUri: string): string {
  const svg = Buffer.from(dataUri.substring(DATA_URI_PREFIX.length), "base64").toString("utf-8");
  return svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
}

/** Averages `data` down to at most `maxPoints` points, keeping the last value exact */
function downsample(data: number[], maxPoints: number): number[] {
  if (data.length <= maxPoints) {
    return data;
  }
  const result: number[] = [];
  const step = data.length / maxPoints;
  for (let i = 0; i < maxPoints; i++) {
    const start = Math.floor(i * step);
    const end = Math.floor((i + 1) * step);
    let sum = 0;
    let count = 0;
    for (let j = start; j < end && j < data.length; j++) {
      sum += data[j];
      count++;
    }
    if (count > 0) {
      result.push(sum / count);
    } else {
      result.push(data[start]);
    }
  }
  result[result.length - 1] = data[data.length - 1];
  return result;
}

/** The largest value, or 0 when every value is below 0 */
function largestValue(values: number[]): number {
  let largest = 0;
  for (const value of values) {
    if (value > largest) {
      largest = value;
    }
  }
  return largest;
}

/** Rounds a chart's top up to 1, 2 or 5 times a power of ten, so axis labels read cleanly */
function niceCeiling(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 1;
  }
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const normalized = value / magnitude;
  let step = 10;
  if (normalized <= 1) {
    step = 1;
  } else if (normalized <= 2) {
    step = 2;
  } else if (normalized <= 5) {
    step = 5;
  }
  return step * magnitude;
}

/** Axis label: whole numbers as-is, others with one decimal */
function formatAxis(value: number): string {
  if (Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(1);
}

/** Keeps only letters and digits, for SVG element ids */
function idSafe(text: string): string {
  return text.replace(/[^a-zA-Z0-9]/g, "");
}

//! ------------------------------ Theme ------------------------------

interface PillStyle {
  stroke: string;
  fill: string;
  textColor: string;
}

/** Colors for dark and light mode */
interface ChartTheme {
  isDark: boolean;
  cardBg: string;
  cardBorder: string;
  cardSubBg: string;
  trackBg: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textDim: string;
  gridLine: string;
  gridLineBase: string;
  dotFill: string;
  // light-mode versions of the chart colors (see adaptColor)
  cpu: string;
  memory: string;
  diskRead: string;
  diskWrite: string;
  power: string;
  gpu: string;
  thermal: string;
  criticalPill: PillStyle;
  warningPill: PillStyle;
}

/** The theme for Raycast's current appearance */
function getTheme(): ChartTheme {
  if (environment.appearance === "dark") {
    return {
      isDark: true,
      cardBg: "rgba(0, 0, 0, 0.25)",
      cardBorder: "#28282C",
      cardSubBg: "#1C1C20",
      trackBg: "#282830",
      textPrimary: "#FFFFFF",
      textSecondary: "#E6E6EA",
      textMuted: "#8E8E93",
      textDim: "#6E6E73",
      gridLine: "#2C2C32",
      gridLineBase: "#3A3A42",
      dotFill: "#FFFFFF",
      cpu: "#BF5AF2",
      memory: "#0A84FF",
      diskRead: "#64D2FF",
      diskWrite: "#FF9F0A",
      power: "#FFD60A",
      gpu: "#30D158",
      thermal: "#FF453A",
      criticalPill: { stroke: "#FF453A", fill: "rgba(255, 69, 58, 0.18)", textColor: "#FF6961" },
      warningPill: { stroke: "#FF9F0A", fill: "rgba(255, 159, 10, 0.16)", textColor: "#FFD60A" },
    };
  }

  return {
    isDark: false,
    cardBg: "rgba(255, 255, 255, 0.25)",
    cardBorder: "#E5E5EA",
    cardSubBg: "#F2F2F7",
    trackBg: "#E5E5EA",
    textPrimary: "#1C1C1E",
    textSecondary: "#2C2C2E",
    textMuted: "#636366",
    textDim: "#8E8E93",
    gridLine: "#E5E5EA",
    gridLineBase: "#C7C7CC",
    dotFill: "#FFFFFF",
    cpu: "#AF52DE",
    memory: "#007AFF",
    diskRead: "#0284C7",
    diskWrite: "#EA580C",
    power: "#D97706",
    gpu: "#16A34A",
    thermal: "#DC2626",
    criticalPill: { stroke: "#FF3B30", fill: "rgba(255, 59, 48, 0.12)", textColor: "#D70015" },
    warningPill: { stroke: "#FF9500", fill: "rgba(255, 149, 0, 0.12)", textColor: "#C96E00" },
  };
}

/**
 * The views pick colors made for dark mode. In light mode each one is swapped for
 * a darker version that reads on a light background
 */
function adaptColor(color: string, theme: ChartTheme): string {
  if (theme.isDark) {
    return color;
  }
  switch (color.toUpperCase()) {
    case "#BF5AF2":
      return theme.cpu;
    case "#0A84FF":
      return theme.memory;
    case "#64D2FF":
      return theme.diskRead;
    case "#FF9F0A":
      return theme.diskWrite;
    case "#FFD60A":
      return theme.power;
    case "#30D158":
      return theme.gpu;
    case "#FF453A":
      return theme.thermal;
    case "#FF375F":
      return "#E11D48";
    case "#5E5CE6":
      return "#4F46E5";
    default:
      return color;
  }
}

//! ------------------------------ Line charts ------------------------------

/** Where the plot sits inside a card, in pixels, and the value at its top */
interface PlotArea {
  left: number;
  right: number;
  top: number;
  bottom: number;
  max: number;
}

/** The SVG paths for one series: the line, and the closed shape under it for the fill */
interface Curve {
  line: string;
  fill: string;
  lastX: number;
  lastY: number;
}

/** Turns values into a smooth curve across the plot area */
function buildCurve(values: number[], area: PlotArea): Curve {
  const plotWidth = area.right - area.left;
  const plotHeight = area.bottom - area.top;
  let stepX = plotWidth;
  if (values.length > 1) {
    stepX = plotWidth / (values.length - 1);
  }

  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const normalized = Math.min(1, Math.max(0, values[i] / area.max));
    xs.push(area.left + i * stepX);
    ys.push(area.bottom - normalized * plotHeight);
  }

  // Each segment is a cubic Bézier with both control points halfway across it
  let line = "M " + xs[0] + " " + ys[0];
  for (let i = 1; i < xs.length; i++) {
    const midX = xs[i - 1] + (xs[i] - xs[i - 1]) / 2;
    line += ` C ${midX} ${ys[i - 1]}, ${midX} ${ys[i]}, ${xs[i]} ${ys[i]}`;
  }

  const last = xs.length - 1;
  const fill = `${line} L ${xs[last]} ${area.bottom} L ${xs[0]} ${area.bottom} Z`;
  return { line: line, fill: fill, lastX: xs[last], lastY: ys[last] };
}

/** The three guide lines (top, middle, bottom) and their axis labels */
function drawGrid(area: PlotArea, unit: string, theme: ChartTheme): string {
  const middle = area.top + (area.bottom - area.top) / 2;
  const labelX = area.left - 8;
  return `
  <line x1="${area.left}" y1="${area.top}" x2="${area.right}" y2="${area.top}" stroke="${theme.gridLine}" stroke-width="1" stroke-dasharray="3,3"/>
  <line x1="${area.left}" y1="${middle}" x2="${area.right}" y2="${middle}" stroke="${theme.gridLine}" stroke-width="1" stroke-dasharray="3,3"/>
  <line x1="${area.left}" y1="${area.bottom}" x2="${area.right}" y2="${area.bottom}" stroke="${theme.gridLineBase}" stroke-width="1"/>
  <text x="${labelX}" y="${area.top + 4}" fill="${theme.textMuted}" font-family="${FONT}" font-size="10" text-anchor="end">${formatAxis(area.max)}${unit}</text>
  <text x="${labelX}" y="${middle + 4}" fill="${theme.textMuted}" font-family="${FONT}" font-size="10" text-anchor="end">${formatAxis(area.max / 2)}${unit}</text>
  <text x="${labelX}" y="${area.bottom + 4}" fill="${theme.textMuted}" font-family="${FONT}" font-size="10" text-anchor="end">0${unit}</text>`;
}

export interface AreaChartOptions {
  label: string;
  color: string;
  unit: string;
  maxValue?: number; // a fixed top for the scale (ex. 100 for percentages), otherwise it fits the data
  width?: number; // 760 when left out
  height?: number; // 180 when left out
  idPrefix?: string; // keeps gradient ids unique when several charts share one image
}

/** A card with one series as a filled curve, its latest value at the top right */
export function generateAreaChart(data: number[], options: AreaChartOptions): string {
  const theme = getTheme();
  let width = 760;
  if (options.width !== undefined) {
    width = options.width;
  }
  let height = 180;
  if (options.height !== undefined) {
    height = options.height;
  }
  const color = adaptColor(options.color, theme);
  const unit = options.unit;

  // Half-width dashboard cards get a narrower left margin
  let paddingLeft = 50;
  if (width <= 400) {
    paddingLeft = 46;
  }

  let values = data;
  if (values.length === 0) {
    values = [0, 0];
  }
  const latest = values[values.length - 1];
  const points = downsample(values, MAX_CHART_POINTS);

  let max = niceCeiling(largestValue(points) * 1.15);
  if (options.maxValue !== undefined) {
    max = Math.max(options.maxValue, largestValue(points));
  }

  const area: PlotArea = { left: paddingLeft, right: width - 16, top: 36, bottom: height - 24, max: max };
  const curve = buildCurve(points, area);

  let idText = options.label;
  if (options.idPrefix !== undefined) {
    idText = options.idPrefix;
  }
  const gradientId = "chartGrad_" + color.replace("#", "") + "_" + idSafe(idText);
  let stopTop = "0.24";
  let stopMid = "0.02";
  if (theme.isDark) {
    stopTop = "0.38";
    stopMid = "0.04";
  }

  const svg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${color}" stop-opacity="${stopTop}"/>
      <stop offset="90%" stop-color="${color}" stop-opacity="${stopMid}"/>
      <stop offset="100%" stop-color="${color}" stop-opacity="0.0"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="10" fill="${theme.cardBg}" stroke="${theme.cardBorder}" stroke-width="1"/>
  ${drawGrid(area, unit, theme)}
  <path d="${curve.fill}" fill="url(#${gradientId})"/>
  <path d="${curve.line}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="${curve.lastX}" cy="${curve.lastY}" r="3.5" fill="${theme.dotFill}" stroke="${color}" stroke-width="2"/>
  <text x="16" y="24" fill="${theme.textSecondary}" font-family="${FONT}" font-size="13" font-weight="600">${escapeXml(options.label)}</text>
  <text x="${width - 16}" y="24" fill="${color}" font-family="${FONT}" font-size="13" font-weight="700" text-anchor="end">${latest.toFixed(1)}${unit}</text>
</svg>`.trim();

  return svgToDataUri(svg);
}

export interface DualChartOptions {
  title: string;
  labelA: string;
  labelB: string;
  colorA: string;
  colorB: string;
  unit: string;
  width?: number; // 760 when left out
  height?: number; // 180 when left out
  idPrefix?: string; // keeps gradient ids unique when several charts share one image
}

/** A card with two series on one scale (ex. disk read and write), both latest values at the top */
export function generateDualAreaChart(dataA: number[], dataB: number[], options: DualChartOptions): string {
  const theme = getTheme();
  let width = 760;
  if (options.width !== undefined) {
    width = options.width;
  }
  let height = 180;
  if (options.height !== undefined) {
    height = options.height;
  }
  const unit = options.unit;
  const colorA = adaptColor(options.colorA, theme);
  const colorB = adaptColor(options.colorB, theme);

  // Half-width dashboard cards get a narrower left margin and a smaller header
  const isCompact = width <= 400;
  let paddingLeft = 55;
  if (isCompact) {
    paddingLeft = 54;
  }

  let valuesA = dataA;
  if (valuesA.length === 0) {
    valuesA = [0, 0];
  }
  let valuesB = dataB;
  if (valuesB.length === 0) {
    valuesB = [0, 0];
  }
  const latestA = valuesA[valuesA.length - 1].toFixed(1);
  const latestB = valuesB[valuesB.length - 1].toFixed(1);
  const pointsA = downsample(valuesA, MAX_CHART_POINTS);
  const pointsB = downsample(valuesB, MAX_CHART_POINTS);

  const max = niceCeiling(Math.max(largestValue(pointsA), largestValue(pointsB)) * 1.15);
  const area: PlotArea = { left: paddingLeft, right: width - 16, top: 36, bottom: height - 24, max: max };
  const curveA = buildCurve(pointsA, area);
  const curveB = buildCurve(pointsB, area);

  let idSuffix = "dual";
  if (options.idPrefix !== undefined) {
    idSuffix = idSafe(options.idPrefix);
  }
  let stopTop = "0.20";
  if (theme.isDark) {
    stopTop = "0.32";
  }

  //* Header: the title, then each series' latest value
  let header = "";
  if (isCompact) {
    header = `
  <text x="16" y="24" fill="${theme.textSecondary}" font-family="${FONT}" font-size="12" font-weight="600">${escapeXml(options.title)}</text>
  <circle cx="${width - 132}" cy="20" r="3.5" fill="${colorA}"/>
  <text x="${width - 124}" y="24" fill="${colorA}" font-family="${FONT}" font-size="11" font-weight="700">${latestA}</text>
  <circle cx="${width - 70}" cy="20" r="3.5" fill="${colorB}"/>
  <text x="${width - 62}" y="24" fill="${colorB}" font-family="${FONT}" font-size="11" font-weight="700">${latestB}${unit}</text>`;
  } else {
    header = `
  <text x="16" y="23" fill="${theme.textSecondary}" font-family="${FONT}" font-size="13" font-weight="600">${escapeXml(options.title)}</text>
  <circle cx="${width - 310}" cy="19" r="4" fill="${colorA}"/>
  <text x="${width - 300}" y="23" fill="${theme.textSecondary}" font-family="${FONT}" font-size="12" font-weight="600">${escapeXml(options.labelA)}: <tspan fill="${colorA}" font-weight="700">${latestA} ${unit}</tspan></text>
  <circle cx="${width - 150}" cy="19" r="4" fill="${colorB}"/>
  <text x="${width - 140}" y="23" fill="${theme.textSecondary}" font-family="${FONT}" font-size="12" font-weight="600">${escapeXml(options.labelB)}: <tspan fill="${colorB}" font-weight="700">${latestB} ${unit}</tspan></text>`;
  }

  const svg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="gradA_${idSuffix}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${colorA}" stop-opacity="${stopTop}"/>
      <stop offset="100%" stop-color="${colorA}" stop-opacity="0.0"/>
    </linearGradient>
    <linearGradient id="gradB_${idSuffix}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${colorB}" stop-opacity="${stopTop}"/>
      <stop offset="100%" stop-color="${colorB}" stop-opacity="0.0"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="10" fill="${theme.cardBg}" stroke="${theme.cardBorder}" stroke-width="1"/>
  ${drawGrid(area, unit, theme)}
  <path d="${curveA.fill}" fill="url(#gradA_${idSuffix})"/>
  <path d="${curveA.line}" fill="none" stroke="${colorA}" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="${curveA.lastX}" cy="${curveA.lastY}" r="3" fill="${theme.dotFill}" stroke="${colorA}" stroke-width="2"/>
  <path d="${curveB.fill}" fill="url(#gradB_${idSuffix})"/>
  <path d="${curveB.line}" fill="none" stroke="${colorB}" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="${curveB.lastX}" cy="${curveB.lastY}" r="3" fill="${theme.dotFill}" stroke="${colorB}" stroke-width="2"/>
  ${header}
</svg>`.trim();

  return svgToDataUri(svg);
}

//! ------------------------------ Bars and cards ------------------------------

/** One segment of a stacked bar */
export interface BarSlice {
  label: string;
  value: number;
  color: string;
}

/** A bar split into colored segments in proportion to `total`, with a legend under it */
export function generateStackedBar(
  slices: BarSlice[],
  total: number,
  title: string,
  width: number,
  height: number,
  subtitle: string,
): string {
  const theme = getTheme();
  const isCompact = width <= 400 || height >= 140;
  const padding = 16;
  const barWidth = width - padding * 2;
  let barY = 34;
  let barHeight = 14;
  if (isCompact) {
    barY = 40;
    barHeight = 16;
  }

  let safeTotal = total;
  if (safeTotal <= 0) {
    safeTotal = 1;
  }

  //* Bar segments, at least 2px wide when the value isn't 0
  const segments: string[] = [];
  let x = padding;
  for (const slice of slices) {
    let sliceWidth = (slice.value / safeTotal) * barWidth;
    if (slice.value > 0 && sliceWidth < 2) {
      sliceWidth = 2;
    }
    if (sliceWidth > 0) {
      const color = adaptColor(slice.color, theme);
      segments.push(`<rect x="${x}" y="${barY}" width="${sliceWidth}" height="${barHeight}" fill="${color}"/>`);
      x += sliceWidth;
    }
  }

  //* Legend: two columns on compact cards, one row otherwise
  const legend: string[] = [];
  for (let i = 0; i < slices.length; i++) {
    const slice = slices[i];
    const color = adaptColor(slice.color, theme);
    const label = escapeXml(slice.label);
    const value = escapeXml(formatBytes(slice.value));
    if (isCompact) {
      const columnWidth = Math.floor(barWidth / 2);
      const lx = padding + (i % 2) * (columnWidth + 8);
      const ly = 74 + Math.floor(i / 2) * 30;
      legend.push(`
  <circle cx="${lx + 4}" cy="${ly + 4}" r="3.5" fill="${color}"/>
  <text x="${lx + 14}" y="${ly + 6}" fill="${theme.textMuted}" font-family="${FONT}" font-size="11">${label}</text>
  <text x="${lx + 14}" y="${ly + 20}" fill="${theme.textPrimary}" font-family="${FONT}" font-size="11" font-weight="600">${value}</text>`);
    } else {
      const itemWidth = barWidth / Math.min(6, slices.length);
      const lx = padding + i * itemWidth;
      const ly = 68;
      legend.push(`
  <circle cx="${lx + 4}" cy="${ly - 3}" r="3.5" fill="${color}"/>
  <text x="${lx + 12}" y="${ly}" fill="${theme.textMuted}" font-family="${FONT}" font-size="10">${label}</text>
  <text x="${lx + 12}" y="${ly + 12}" fill="${theme.textPrimary}" font-family="${FONT}" font-size="10" font-weight="600">${value}</text>`);
    }
  }

  const clipId = "barClip_" + title.replace(/[^a-zA-Z0-9]/g, "_");

  const svg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${width}" height="${height}" rx="10" fill="${theme.cardBg}" stroke="${theme.cardBorder}" stroke-width="1"/>
  <text x="16" y="24" fill="${theme.textSecondary}" font-family="${FONT}" font-size="13" font-weight="600">${escapeXml(title)}</text>
  <text x="${width - 16}" y="24" fill="${theme.textMuted}" font-family="${FONT}" font-size="11" text-anchor="end">${escapeXml(subtitle)}</text>
  <clipPath id="${clipId}">
    <rect x="${padding}" y="${barY}" width="${barWidth}" height="${barHeight}" rx="4"/>
  </clipPath>
  <g clip-path="url(#${clipId})">
    <rect x="${padding}" y="${barY}" width="${barWidth}" height="${barHeight}" fill="${theme.trackBg}"/>
    ${segments.join("\n")}
  </g>
  ${legend.join("\n")}
</svg>`.trim();

  return svgToDataUri(svg);
}

/** One row of a leaderboard card */
export interface LeaderboardItem {
  name: string;
  value: string;
}

/** A card ranking up to five apps, with their values on the right */
export function generateMiniLeaderboardCard(
  title: string,
  items: LeaderboardItem[],
  accentColor: string,
  width: number,
  height: number,
): string {
  const theme = getTheme();
  const accent = adaptColor(accentColor, theme);
  const rowHeight = 26;

  const rows: string[] = [];
  for (let i = 0; i < items.length && i < 5; i++) {
    const item = items[i];
    const y = 36 + i * rowHeight + 17;

    let name = item.name;
    if (name.length > 20) {
      name = name.substring(0, 19) + "...";
    }

    // Every other row gets a faint background
    if (i % 2 === 0) {
      let opacity = 1;
      if (theme.isDark) {
        opacity = 0.6;
      }
      rows.push(
        `<rect x="10" y="${y - 13}" width="${width - 20}" height="${rowHeight - 2}" rx="4" fill="${theme.cardSubBg}" opacity="${opacity}"/>`,
      );
    }
    rows.push(`
  <text x="16" y="${y}" fill="${theme.textDim}" font-family="${FONT}" font-size="11" font-weight="600">${i + 1}</text>
  <text x="34" y="${y}" fill="${theme.textPrimary}" font-family="${FONT}" font-size="12" font-weight="600">${escapeXml(name)}</text>
  <text x="${width - 16}" y="${y}" fill="${accent}" font-family="${FONT}" font-size="12" font-weight="700" text-anchor="end">${escapeXml(item.value)}</text>`);
  }

  if (items.length === 0) {
    rows.push(
      `<text x="${width / 2}" y="${height / 2 + 4}" fill="${theme.textMuted}" font-family="${FONT}" font-size="12" text-anchor="middle">No active applications</text>`,
    );
  }

  const svg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${width}" height="${height}" rx="10" fill="${theme.cardBg}" stroke="${theme.cardBorder}" stroke-width="1"/>
  <text x="16" y="24" fill="${theme.textSecondary}" font-family="${FONT}" font-size="13" font-weight="600">${escapeXml(title)}</text>
  ${rows.join("\n")}
</svg>`.trim();

  return svgToDataUri(svg);
}

/** Two half-width cards side by side in one image. Either side can be empty (null) */
export function renderCardRow(left: string | null, right: string | null, width: number, height: number): string {
  const rightX = Math.floor((width - 12) / 2) + 12;

  let leftGroup = "";
  if (left !== null) {
    leftGroup = `<g>${innerSvg(left)}</g>`;
  }
  let rightGroup = "";
  if (right !== null) {
    rightGroup = `<g transform="translate(${rightX}, 0)">${innerSvg(right)}</g>`;
  }

  const svg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  ${leftGroup}
  ${rightGroup}
</svg>`.trim();

  return svgToDataUri(svg);
}

//! ------------------------------ Dashboard warnings ------------------------------

/** A warning pill above the dashboard cards */
export interface WarningPill {
  id: string;
  label: string;
  level: "critical" | "warning";
}

/** Up to four warning pills in one row, or null when there are none */
export function generateWarningPills(warnings: WarningPill[], width: number): string | null {
  if (warnings.length === 0) {
    return null;
  }

  const theme = getTheme();
  const gap = 10;
  const pillHeight = 28;
  const count = Math.min(warnings.length, 4);
  const pillWidth = Math.floor((width - (count - 1) * gap) / count);

  const pills: string[] = [];
  for (let i = 0; i < count; i++) {
    let style = theme.warningPill;
    if (warnings[i].level === "critical") {
      style = theme.criticalPill;
    }
    pills.push(`
  <g transform="translate(${i * (pillWidth + gap)}, 3)">
    <rect width="${pillWidth}" height="${pillHeight}" rx="14" fill="${style.fill}" stroke="${style.stroke}" stroke-width="1.2"/>
    <circle cx="14" cy="14" r="4" fill="${style.stroke}"/>
    <text x="25" y="18" fill="${style.textColor}" font-family="${FONT}" font-size="11" font-weight="600">${escapeXml(warnings[i].label)}</text>
  </g>`);
  }

  const height = pillHeight + 6;
  const svg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  ${pills.join("\n")}
</svg>`.trim();

  return svgToDataUri(svg);
}

//! ------------------------------ Not running ------------------------------

/** A dimmed window icon with a pulse line, and a message under it */
export function generateInactiveSvg(message: string): string {
  const theme = getTheme();
  const width = 760;
  const height = 400;
  const centerX = width / 2;
  const centerY = height / 2;

  // The icon: a 52 x 40 window outline
  const iconW = 52;
  const iconH = 40;
  const iconX = centerX - iconW / 2;
  const iconY = centerY - 44;

  const strokeColor = "#8E8E93";
  let strokeOpacity = 0.45;
  let textColor = "rgba(0, 0, 0, 0.45)";
  if (theme.isDark) {
    strokeOpacity = 0.5;
    textColor = "rgba(255, 255, 255, 0.45)";
  }

  const svg = `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <rect x="${iconX}" y="${iconY}" width="${iconW}" height="${iconH}" rx="8" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-opacity="${strokeOpacity}"/>
  <line x1="${iconX}" y1="${iconY + 12}" x2="${iconX + iconW}" y2="${iconY + 12}" stroke="${strokeColor}" stroke-width="1.2" stroke-opacity="${strokeOpacity * 0.7}"/>
  <circle cx="${iconX + 7}" cy="${iconY + 6}" r="1.5" fill="${strokeColor}" fill-opacity="${strokeOpacity}"/>
  <circle cx="${iconX + 12}" cy="${iconY + 6}" r="1.5" fill="${strokeColor}" fill-opacity="${strokeOpacity}"/>
  <circle cx="${iconX + 17}" cy="${iconY + 6}" r="1.5" fill="${strokeColor}" fill-opacity="${strokeOpacity}"/>
  <path d="M ${iconX + 8} ${iconY + 26} L ${iconX + 18} ${iconY + 26} L ${iconX + 22} ${iconY + 18} L ${iconX + 27} ${iconY + 33} L ${iconX + 31} ${iconY + 22} L ${iconX + 34} ${iconY + 26} L ${iconX + 44} ${iconY + 26}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${strokeOpacity * 1.1}"/>
  <text x="${centerX}" y="${centerY + 24}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', sans-serif" font-size="16" font-weight="600" fill="${textColor}">${escapeXml(message)}</text>
</svg>`.trim();

  return svgToDataUri(svg);
}
