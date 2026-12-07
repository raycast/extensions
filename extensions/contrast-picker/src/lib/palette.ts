import { RGB, fromOklch, hexToRgb, toHex, toOklch, toOklchString } from "./color";
import { passesWcag, wcagRatio } from "./contrast";
import { PairLevel, pairLevel } from "./matrix";

export const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
export type Step = (typeof STEPS)[number];

// OKLCH lightness and chroma curve close to the Tailwind CSS v4 palette.
const LIGHTNESS = [0.971, 0.936, 0.885, 0.808, 0.704, 0.62, 0.546, 0.48, 0.42, 0.37, 0.27];
const CHROMA = [0.1, 0.22, 0.42, 0.68, 0.9, 1, 0.98, 0.88, 0.75, 0.62, 0.48];
const MAX_PEAK_CHROMA = 0.32;

const WHITE: RGB = { r: 1, g: 1, b: 1 };
const BLACK: RGB = { r: 0, g: 0, b: 0 };

export type Swatch = {
  step: Step;
  rgb: RGB;
  /** True for the step that is your exact input color. */
  base: boolean;
  onWhite: number;
  onBlack: number;
  whiteLevel: PairLevel;
  blackLevel: PairLevel;
};

/**
 * Builds a 50–950 scale around one color. The input color becomes the step with the nearest lightness,
 * unchanged. The other steps keep its hue and follow a Tailwind-like lightness and chroma curve.
 */
export function generatePalette(input: RGB): Swatch[] {
  const base = hexToRgb(toHex(input));
  const { l, c, h } = toOklch(base);
  const baseIndex = LIGHTNESS.reduce(
    (best, value, i) => (Math.abs(value - l) < Math.abs(LIGHTNESS[best] - l) ? i : best),
    0,
  );
  const peak = Math.min(c / CHROMA[baseIndex], Math.max(c, MAX_PEAK_CHROMA));

  return STEPS.map((step, i) => {
    const rgb = i === baseIndex ? base : fromOklch(LIGHTNESS[i], peak * CHROMA[i], h);
    const onWhite = wcagRatio(rgb, WHITE);
    const onBlack = wcagRatio(rgb, BLACK);
    return {
      step,
      rgb,
      base: i === baseIndex,
      onWhite,
      onBlack,
      whiteLevel: pairLevel(onWhite),
      blackLevel: pairLevel(onBlack),
    };
  });
}

/** The lightest step that passes WCAG AA as normal text on white, and the darkest one on black. */
export function textSteps(swatches: Swatch[]): { onWhite?: Step; onBlack?: Step } {
  const onWhite = swatches.find((s) => passesWcag(s.onWhite, "aa", false))?.step;
  const onBlack = [...swatches].reverse().find((s) => passesWcag(s.onBlack, "aa", false))?.step;
  return { onWhite, onBlack };
}

/** Pairs inside the palette that pass AA for normal text: a dark step on a light step. */
export function innerPairs(swatches: Swatch[]): { text: Step; background: Step; ratio: number }[] {
  const pairs: { text: Step; background: Step; ratio: number }[] = [];
  for (const background of swatches.filter((s) => s.step <= 100)) {
    const text = swatches.find(
      (s) => s.step > background.step && passesWcag(wcagRatio(s.rgb, background.rgb), "aa", false),
    );
    if (text) pairs.push({ text: text.step, background: background.step, ratio: wcagRatio(text.rgb, background.rgb) });
  }
  for (const background of swatches.filter((s) => s.step >= 900)) {
    const text = [...swatches]
      .reverse()
      .find((s) => s.step < background.step && passesWcag(wcagRatio(s.rgb, background.rgb), "aa", false));
    if (text) pairs.push({ text: text.step, background: background.step, ratio: wcagRatio(text.rgb, background.rgb) });
  }
  return pairs;
}

/** A safe CSS name: lowercase letters, digits and dashes. */
export function paletteName(raw: string | undefined): string {
  const name = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return name || "brand";
}

export type PaletteFormat = "theme" | "css" | "json" | "tailwind3";

export function formatPalette(swatches: Swatch[], name: string, format: PaletteFormat): string {
  switch (format) {
    case "theme":
      return `@theme {\n${swatches.map((s) => `  --color-${name}-${s.step}: ${toOklchString(s.rgb)};`).join("\n")}\n}`;
    case "css":
      return `:root {\n${swatches.map((s) => `  --${name}-${s.step}: ${toHex(s.rgb)};`).join("\n")}\n}`;
    case "json":
      return JSON.stringify(
        { [name]: Object.fromEntries(swatches.map((s) => [String(s.step), toHex(s.rgb)])) },
        null,
        2,
      );
    case "tailwind3":
      return `${/^[a-z_$][\w$]*$/i.test(name) ? name : `"${name}"`}: {\n${swatches.map((s) => `  ${s.step}: "${toHex(s.rgb)}",`).join("\n")}\n},`;
  }
}
