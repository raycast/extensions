/**
 * Pure helpers for the Agent Usage widget: the "filling glyph" icon and
 * percentage parsing. Kept free of @raycast/api so it runs under `node --test`.
 */
import type { PercentageDisplayMode } from "./percentage-display.ts";
import type { WidgetGlyph } from "./widget-glyphs.ts";

export const WIDGET_OUTLINE_COLOR = "#8E8E93";
export const WIDGET_GREEN = "#30D158";
export const WIDGET_YELLOW = "#FFD60A";
export const WIDGET_RED = "#FF453A";

/** Warning color keyed to how much quota REMAINS, regardless of display mode. */
export function getWidgetUsageColor(percentRemaining: number): string {
  if (percentRemaining > 50) return WIDGET_GREEN;
  if (percentRemaining > 20) return WIDGET_YELLOW;
  return WIDGET_RED;
}

/**
 * How full the glyph is drawn (0–1). In "used" mode the glyph fills up as the
 * quota is consumed; in "remaining" mode it drains towards empty.
 */
export function getWidgetFillFraction(percentRemaining: number, mode: PercentageDisplayMode): number {
  const remaining = clampPercent(percentRemaining);
  return (mode === "used" ? 100 - remaining : remaining) / 100;
}

/** "42%" style label for the tile, following the widget's display mode. */
export function formatWidgetPercent(percentRemaining: number, mode: PercentageDisplayMode): string {
  const remaining = clampPercent(percentRemaining);
  return `${Math.round(mode === "used" ? 100 - remaining : remaining)}%`;
}

/**
 * Recover the REMAINING percentage from a provider accessory text such as
 * "42%" or "57.5%". Accessory texts follow the extension-wide display mode,
 * so "used" texts are flipped back. Returns null for non-percent texts
 * (balances, "Not Configured", …).
 */
export function parseAccessoryRemainingPercent(text: string, accessoryMode: PercentageDisplayMode): number | null {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*%\s*$/.exec(text);
  if (!match) return null;
  const value = clampPercent(Number(match[1]));
  return accessoryMode === "used" ? 100 - value : value;
}

/**
 * Build an SVG of the agent glyph: a grey outline over a transparent body,
 * filled from the bottom up to `fraction` with `color`. Pass `fraction: null`
 * to draw the outline only (no reading).
 */
export function buildWidgetIconSvg(glyph: WidgetGlyph, fraction: number | null, color: string): string {
  const [x, y, width, height] = glyph.viewBox.split(/[\s,]+/).map(Number);
  const size = Math.max(width, height);
  const strokeWidth = round(size * 0.035);
  const pad = strokeWidth;
  const viewBox = [x - pad, y - pad, width + pad * 2, height + pad * 2].map(round).join(" ");

  const paths = glyph.paths
    .map((p) => `<path d="${escapeAttr(p.d)}"${p.fillRule ? ` fill-rule="${p.fillRule}"` : ""}/>`)
    .join("");
  const rootRule = glyph.fillRule ? ` fill-rule="${glyph.fillRule}" clip-rule="${glyph.fillRule}"` : "";

  let fillLayer = "";
  if (fraction !== null && Number.isFinite(fraction) && fraction > 0) {
    const f = Math.min(1, Math.max(0, fraction));
    const top = round(y + height * (1 - f));
    const rectHeight = round(y + height + pad - top);
    fillLayer =
      `<clipPath id="level"><rect x="${round(x - pad)}" y="${top}" width="${round(width + pad * 2)}" height="${rectHeight}"/></clipPath>` +
      `<g clip-path="url(#level)" fill="${color}"${rootRule}>${paths}</g>`;
  }

  const outline =
    `<g fill="none" stroke="${WIDGET_OUTLINE_COLOR}" stroke-width="${strokeWidth}" ` +
    `stroke-linejoin="round" stroke-linecap="round">${paths}</g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="${viewBox}">${fillLayer}${outline}</svg>`;
}

export function toSvgDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function round(value: number): number {
  return Number(value.toFixed(3));
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}
