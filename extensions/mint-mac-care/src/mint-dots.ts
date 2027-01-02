// Mint's dot language in Raycast (design/inkdot-mint-2026-10-23/language.md; Yukun approved the pictures on
// 2026-12-30): thin figures, dots the only ornament, colour only in dots. Every dot stands for an amount, so the dots
// add up to the words beside them. Dots are written as one path of round points, a tenth of a point to a unit: about 8
// bytes a dot, where a circle of its own took 45, so a list can give every row its picture.

import { escapeXML, fitText, palette, textWidth } from "./mint-visuals";
import type { Appearance } from "./mint-visuals";

export type Dot = [number, number];
export type Ink = ReturnType<typeof palette>;

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif";
const num = (value: number) => String(Math.round(value * 10) / 10);

/** Dots as one path's `d`, in tenths of a point, drawn row by row so each step is short. */
export function dotsPath(list: Dot[]): string {
  const tenths = list.map(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]);
  tenths.sort((a, b) => Math.round(a[1] / 30) - Math.round(b[1] / 30) || a[0] - b[0]);
  let [atX, atY] = [0, 0];
  return tenths
    .map(([x, y], index) => {
      const step = index ? `m${x - atX} ${y - atY}h1` : `M${x} ${y}h1`;
      [atX, atY] = [x + 1, y];
      return step.replace(/ -/g, "-");
    })
    .join("");
}

/** Dots of one radius and one ink. */
export function dots(list: Dot[], radius: number, ink: string, opacity = 1): string {
  if (!list.length) return "";
  const alpha = opacity < 1 ? ` stroke-opacity="${opacity}"` : "";
  return `<path transform="scale(.1)" d="${dotsPath(list)}" fill="none" stroke="${ink}"${alpha} stroke-width="${num(radius * 20)}" stroke-linecap="round"/>`;
}

/** Where a disc's dots sit: a sunflower's packing, so the area is the space. */
export function sunflower(count: number, cx: number, cy: number, radius: number): Dot[] {
  return Array.from({ length: count }, (_, index): Dot => {
    const from = radius * Math.sqrt((index + 0.5) / count);
    const turn = index * 2.399963;
    return [cx + from * Math.cos(turn), cy + from * Math.sin(turn)];
  });
}

/** The size something had before, kept as an outline. */
export function outline(count: number, cx: number, cy: number, radius: number): Dot[] {
  return Array.from({ length: count }, (_, index): Dot => {
    const turn = (index / count) * Math.PI * 2;
    return [cx + radius * Math.cos(turn), cy + radius * Math.sin(turn)];
  });
}

export type TextStyle = { size: number; ink: string; weight?: number; anchor?: "middle" | "end"; room?: number };
export function say(x: number, y: number, value: string, style: TextStyle): string {
  const shown = style.room === undefined ? value : fitText(value, style.room, style.size, style.weight);
  const weight = style.weight && style.weight !== 400 ? ` font-weight="${style.weight}"` : "";
  const anchor = style.anchor ? ` text-anchor="${style.anchor}"` : "";
  return `<text x="${num(x)}" y="${num(y)}" font-size="${style.size}" fill="${style.ink}"${weight}${anchor}>${escapeXML(shown)}</text>`;
}

/**
 * SF Pro's thin figures, set a little tight, in em as drawn: a digit's own width, less the letter spacing (measured
 * 2026-12-30), and the point sits closer after a 7 and before a 1.
 */
const THIN: Record<string, number> = {
  "0": 0.566,
  "1": 0.384,
  "2": 0.535,
  "3": 0.545,
  "4": 0.561,
  "5": 0.551,
  "6": 0.567,
  "7": 0.51,
  "8": 0.562,
  "9": 0.567,
  "%": 0.7,
};
export const thinWidth = (value: string, size: number): number =>
  ([...value].reduce((sum, char) => sum + (THIN[char] ?? 0.182), 0) -
    (value.includes("7.") ? 0.09 : 0) -
    (value.includes(".1") ? 0.056 : 0)) *
  size;
/** "17.2 GB" as the figure and its unit; a value with no unit is all figure. */
export function splitFigure(value: string): [string, string] {
  const match = value.match(/^([\d.,]+)\s+(\S+)$/u);
  return match ? [match[1], match[2]] : [value, ""];
}

/** A thin figure with its unit and words small beside it; `end` is where they stop. */
export function figure(
  x: number,
  y: number,
  value: string,
  words: string,
  size: number,
  p: Ink,
): { svg: string; end: number } {
  const [number, unit] = splitFigure(value);
  const after = x + thinWidth(number, size) + size * 0.14;
  const beside = [unit, words].filter(Boolean).join(" ");
  const small = Math.round(size * 0.33);
  const svg =
    `<text x="${num(x)}" y="${num(y)}" font-size="${size}" font-weight="200" letter-spacing="${num(-size * 0.03)}" fill="${p.primary}">${escapeXML(number)}</text>` +
    (beside ? say(after, y, beside, { size: small, ink: p.secondary }) : "");
  return { svg, end: after + textWidth(beside, small) };
}

export function openSVG(width: number, height: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}" font-family="${FONT}">`;
}

const DARKER: Record<string, string> = { "#3DDC84": "#1E9E57", "#62A3FF": "#2F74D8", "#F5BD45": "#B7811A" };
/** A group's colour as a dot wears it: darker on a light window, where the bright one fades. */
export function dotInk(color: string, appearance: Appearance): string {
  return appearance === "light" ? (DARKER[color] ?? color) : color;
}
