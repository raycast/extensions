import { createHash } from "node:crypto";

const SATURATION = 0.7;
const LIGHTNESS = 0.7;

function hslToRgb(hue: number, saturation: number, lightness: number): [number, number, number] {
  const normalizedHue = hue / 360;
  const q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation;
  const p = 2 * lightness - q;

  return [normalizedHue + 1 / 3, normalizedHue, normalizedHue - 1 / 3].map((channel) => {
    let value = channel;
    if (value < 0) value += 1;
    if (value > 1) value -= 1;
    if (value < 1 / 6) value = p + (q - p) * 6 * value;
    else if (value < 0.5) value = q;
    else if (value < 2 / 3) value = p + (q - p) * 6 * (2 / 3 - value);
    else value = p;
    return Math.round(value * 255);
  }) as [number, number, number];
}

/**
 * Generates a deterministic hex color from a string.
 * Matches the previous color-hash output with saturation 0.7 and lightness 0.7.
 */
export function stringToHexColor(value: string): string {
  const hash = Number.parseInt(createHash("sha256").update(value).digest("hex").slice(0, 8), 16);
  const hue = hash % 359;
  const rgb = hslToRgb(hue, SATURATION, LIGHTNESS);
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
