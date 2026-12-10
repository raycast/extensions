import { RGB, hexToRgb, toHex } from "./color";
import { wcagRatio } from "./contrast";

export type ColorBucket = { hex: string; count: number };
export type RegionHistogram = { width: number; height: number; total: number; buckets: ColorBucket[] };

export type RegionPair = { foreground: string; background: string; backgroundShare: number; textShare: number };

/** Groups that are this close to the background are part of it (gradients, noise). */
const SAME_AS_BACKGROUND = 1.15;

/**
 * Finds the text color and the background in a captured box.
 * The background is the most common color. The text is the strongest-contrast color among the
 * common other colors. Anti-aliased edge pixels are mixes with less contrast, so they are skipped.
 */
export function detectPair(histogram: RegionHistogram): RegionPair | undefined {
  const [background, ...rest] = histogram.buckets;
  if (!background || histogram.total === 0) return undefined;
  const bg = hexToRgb(background.hex);

  // Merge groups that look the same as the background into it.
  const others = rest.filter((bucket) => wcagRatio(hexToRgb(bucket.hex), bg) >= SAME_AS_BACKGROUND);
  const backgroundCount = histogram.buckets
    .filter((bucket) => !others.includes(bucket))
    .reduce((sum, bucket) => sum + bucket.count, 0);
  if (others.length === 0) return undefined;

  const largest = Math.max(...others.map((bucket) => bucket.count));
  if (largest < 3) return undefined;
  const minimum = largest * 0.15;
  const candidates = others.filter((bucket) => bucket.count >= minimum);
  const text = candidates.reduce((best, bucket) =>
    wcagRatio(hexToRgb(bucket.hex), bg) > wcagRatio(hexToRgb(best.hex), bg) ? bucket : best,
  );

  return {
    foreground: normalize(text.hex),
    background: normalize(background.hex),
    backgroundShare: backgroundCount / histogram.total,
    textShare: text.count / histogram.total,
  };
}

function normalize(hex: string): string {
  const rgb: RGB = hexToRgb(hex);
  return toHex(rgb);
}

export function parseHistogram(json: string | null | undefined): RegionHistogram | undefined {
  if (!json) return undefined;
  try {
    const value = JSON.parse(json) as RegionHistogram;
    return Array.isArray(value.buckets) && typeof value.total === "number" ? value : undefined;
  } catch {
    return undefined;
  }
}
