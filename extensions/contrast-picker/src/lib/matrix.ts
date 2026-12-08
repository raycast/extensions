import { RGB, parseColor, resolvePair, toHex } from "./color";
import { apcaLc, passesWcag, wcagRatio } from "./contrast";

export const MAX_COLORS = 10;

/** The best WCAG level a pair reaches for text. */
export type PairLevel = "aaa" | "aa" | "aaLarge" | "fail";

export const LEVEL_LABEL: Record<PairLevel, string> = {
  aaa: "AAA",
  aa: "AA",
  aaLarge: "AA Large",
  fail: "Fail",
};

export type MatrixCell = { text: number; background: number; ratio: number; lc: number; level: PairLevel };

export function pairLevel(ratio: number): PairLevel {
  if (passesWcag(ratio, "aaa", false)) return "aaa";
  if (passesWcag(ratio, "aa", false)) return "aa";
  if (passesWcag(ratio, "aa", true)) return "aaLarge";
  return "fail";
}

/**
 * Every ordered pair of colors: `cells[i][j]` is color `i` as text on color `j` as background.
 * The diagonal (a color on itself) is `undefined`. WCAG is the same both ways; APCA Lc is not.
 */
export function buildMatrix(colors: RGB[]): (MatrixCell | undefined)[][] {
  return colors.map((text, i) =>
    colors.map((background, j) => {
      if (i === j) return undefined;
      const ratio = wcagRatio(text, background);
      return { text: i, background: j, ratio, lc: apcaLc(text, background), level: pairLevel(ratio) };
    }),
  );
}

/** All pairs, highest contrast first. */
export function rankedPairs(cells: (MatrixCell | undefined)[][]): MatrixCell[] {
  return cells
    .flat()
    .filter((cell): cell is MatrixCell => cell !== undefined)
    .sort((a, b) => b.ratio - a.ratio || Math.abs(b.lc) - Math.abs(a.lc));
}

/** How many ordered pairs reach each level. */
export function levelCounts(cells: (MatrixCell | undefined)[][]): Record<PairLevel, number> {
  const counts: Record<PairLevel, number> = { aaa: 0, aa: 0, aaLarge: 0, fail: 0 };
  for (const cell of cells.flat()) if (cell) counts[cell.level] += 1;
  return counts;
}

/**
 * Keeps the valid colors, without duplicates (same 8-bit hex), up to MAX_COLORS.
 * Transparent colors are shown over white.
 */
export function uniqueColors(inputs: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const input of inputs) {
    const parsed = parseColor(input);
    if (!parsed) continue;
    const hex = toHex(resolvePair(parsed, { r: 1, g: 1, b: 1, alpha: 1, input: "#fff" }).fg);
    if (seen.has(hex)) continue;
    seen.add(hex);
    result.push(input.trim());
    if (result.length >= MAX_COLORS) break;
  }
  return result;
}

/** The solid color that is shown for a palette entry. */
export function solidColor(input: string): RGB | undefined {
  const parsed = parseColor(input);
  return parsed && resolvePair(parsed, { r: 1, g: 1, b: 1, alpha: 1, input: "#fff" }).fg;
}
