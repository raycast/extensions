import type { PrinterStats } from "./snmp-client";

export interface SupplyGauge {
  id: "black" | "cyan" | "magenta" | "yellow" | "waste";
  title: string;
  /** Remaining toner, or how full the waste bottle is. Null when the printer doesn't report a level. */
  percent: number | null;
  needsAttention: boolean;
  status: string;
  color: { light: string; dark: string };
}

const LOW_TONER_PERCENT = 10;
const FULL_WASTE_PERCENT = 90;

const ALERT_COLOR = { light: "#D92D20", dark: "#FF5A4F" };
const GAUGE_COLORS = {
  black: { light: "#1F2328", dark: "#E6E8EB" },
  cyan: { light: "#0099CC", dark: "#22C3EE" },
  magenta: { light: "#C2188F", dark: "#F46BD0" },
  yellow: { light: "#D9A300", dark: "#FFD43B" },
  waste: { light: "#6B7280", dark: "#9CA3AF" },
};

const parsePercent = (value: string | null): number | null => {
  const percent = parseInt(value ?? "", 10);
  return isNaN(percent) ? null : Math.min(100, Math.max(0, percent));
};

const createTonerGauge = (id: "black" | "cyan" | "magenta" | "yellow", title: string, level: string | null) => {
  const percent = parsePercent(level);
  const needsAttention = percent !== null && percent < LOW_TONER_PERCENT;
  return {
    id,
    title,
    percent,
    needsAttention,
    status: percent === null ? "Level unknown" : needsAttention ? "Low" : "Remaining",
    color: needsAttention ? ALERT_COLOR : GAUGE_COLORS[id],
  };
};

export const getSupplyGauges = (stats: PrinterStats): SupplyGauge[] => {
  const gauges: SupplyGauge[] = [createTonerGauge("black", "Black", stats.blackInkLevel)];

  // A monochrome printer reports no color toner at all, so don't show empty gauges for it.
  if (stats.cyanInkLevel || stats.magentaInkLevel || stats.yellowInkLevel) {
    gauges.push(
      createTonerGauge("cyan", "Cyan", stats.cyanInkLevel),
      createTonerGauge("magenta", "Magenta", stats.magentaInkLevel),
      createTonerGauge("yellow", "Yellow", stats.yellowInkLevel),
    );
  }

  const wastePercent = parsePercent(stats.wasteTonerBottle);
  if (wastePercent !== null) {
    const needsAttention = wastePercent >= FULL_WASTE_PERCENT;
    gauges.push({
      id: "waste",
      title: "Waste Bottle",
      percent: wastePercent,
      needsAttention,
      status: needsAttention ? "Almost full" : "Used",
      color: needsAttention ? ALERT_COLOR : GAUGE_COLORS.waste,
    });
  }

  return gauges;
};

const CENTER = 100;
const RADIUS = 78;
const START_ANGLE = 135;
const SWEEP_ANGLE = 270;
const GAUGE_WIDTH = 200;
const GAUGE_SPACING = 30;
const GAUGE_HEIGHT = 250;
const FONT_FAMILY = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";

const getArcPath = (fraction: number): string => {
  const getPoint = (angle: number) => {
    const radians = (angle * Math.PI) / 180;
    return `${(CENTER + RADIUS * Math.cos(radians)).toFixed(2)} ${(CENTER + RADIUS * Math.sin(radians)).toFixed(2)}`;
  };
  const sweep = SWEEP_ANGLE * fraction;
  return `M ${getPoint(START_ANGLE)} A ${RADIUS} ${RADIUS} 0 ${sweep > 180 ? 1 : 0} 1 ${getPoint(START_ANGLE + sweep)}`;
};

export const formatPercent = (percent: number | null): string => (percent === null ? "?" : `${percent}%`);

const renderGauge = (gauge: SupplyGauge, index: number, theme: "light" | "dark"): string => {
  const color = gauge.color[theme];
  const textColor = theme === "light" ? "#1F2328" : "#F5F6F7";
  const secondaryColor = theme === "light" ? "#6B7280" : "#A1A6AD";
  const drawArc = (fraction: number, stroke: string, opacity = 1) =>
    `<path d="${getArcPath(fraction)}" fill="none" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="16" stroke-linecap="round"/>`;
  const drawText = (text: string, y: number, size: number, fill: string, weight = 400) =>
    `<text x="${CENTER}" y="${y}" text-anchor="middle" font-family="${FONT_FAMILY}" font-size="${size}" font-weight="${weight}" fill="${fill}">${text}</text>`;

  return [
    `<g transform="translate(${index * (GAUGE_WIDTH + GAUGE_SPACING)} 0)">`,
    drawArc(1, textColor, 0.12),
    gauge.percent ? drawArc(gauge.percent / 100, color) : "",
    drawText(formatPercent(gauge.percent), 115, 44, textColor, 600),
    drawText(gauge.title, 206, 28, textColor, 600),
    drawText(gauge.status, 238, 24, gauge.needsAttention ? color : secondaryColor),
    `</g>`,
  ].join("");
};

/** Draws all gauges side by side in a single image. */
export const getGaugesImage = (gauges: SupplyGauge[], theme: "light" | "dark"): string => {
  const width = gauges.length * (GAUGE_WIDTH + GAUGE_SPACING) - GAUGE_SPACING;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${GAUGE_HEIGHT}" viewBox="0 0 ${width} ${GAUGE_HEIGHT}">`,
    ...gauges.map((gauge, index) => renderGauge(gauge, index, theme)),
    `</svg>`,
  ].join("");
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
};
