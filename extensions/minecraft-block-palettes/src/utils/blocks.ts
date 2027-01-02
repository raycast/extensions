import type { Palette } from "../types";

export const paletteUrl = (id: number) => `https://www.blockpalettes.com/palette/${id}`;

export function normalizeBlockName(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

export function getPaletteBlocks(palette: Palette): [string, string, string, string, string, string] {
  return [
    normalizeBlockName(palette.blockOne),
    normalizeBlockName(palette.blockTwo),
    normalizeBlockName(palette.blockThree),
    normalizeBlockName(palette.blockFour),
    normalizeBlockName(palette.blockFive),
    normalizeBlockName(palette.blockSix),
  ];
}

/** "stripped_cherry_log" -> "Stripped Cherry Log" (same formatting the website uses). */
export function humanizeBlock(block: string): string {
  return block.replace(/_/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export function blockListText(palette: Palette): string {
  return getPaletteBlocks(palette).map(humanizeBlock).join(", ");
}

/** Turns free-form search input into the identifier-ish form block names use ("Stone Bricks" -> "stone_bricks"). */
export function normalizeQuery(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function tokenVariants(token: string): string[] {
  const variants = new Set<string>([token]);
  if (token.length > 3 && token.endsWith("s")) {
    variants.add(token.slice(0, -1));
  }
  if (token.length > 2) {
    variants.add(`${token}s`);
  }
  return [...variants];
}

/**
 * Finds the blocks a free-form query refers to, best match first.
 *
 * - An exact multi-word block name ("stone bricks" / "stone_bricks") returns just that block.
 * - Otherwise every token has to match a block name, so "oak planks" narrows down to oak planks
 *   while "cherry" returns all cherry blocks and "logs" also finds "_log" blocks. A single word that
 *   happens to be a block ("stone") also finds the blocks built from it ("stone_bricks", ...).
 * - Matches are ranked by how well they match (whole word > prefix > substring), then by how
 *   many palettes use the block, then alphabetically.
 */
export function findMatchingBlocks(
  query: string,
  blockNames: readonly string[],
  popularity: ReadonlyMap<string, number> = new Map(),
): string[] {
  const normalized = normalizeQuery(query);
  if (!normalized) {
    return [];
  }

  const tokens = normalized.split("_").filter(Boolean);
  if (tokens.length === 0) {
    return [];
  }
  if (tokens.length > 1 && blockNames.includes(normalized)) {
    return [normalized];
  }

  const wholeWordMatches: { name: string; score: number }[] = [];
  const partialMatches: { name: string; score: number }[] = [];

  for (const name of blockNames) {
    const words = name.split("_");
    let score = 0;
    let matchesAllTokens = true;
    let matchesWholeWords = true;

    for (const token of tokens) {
      const variants = tokenVariants(token);
      if (words.some((word) => variants.includes(word))) {
        score += 4;
      } else {
        matchesWholeWords = false;
        if (variants.some((variant) => name.startsWith(variant))) {
          score += 2;
        } else if (variants.some((variant) => name.includes(variant))) {
          score += 1;
        } else {
          matchesAllTokens = false;
          break;
        }
      }
    }

    if (!matchesAllTokens) {
      continue;
    }
    if (name.startsWith(normalized)) {
      score += 2;
    }
    (matchesWholeWords ? wholeWordMatches : partialMatches).push({ name, score });
  }

  // Prefer blocks that contain every token as a word ("stone" -> stone, stone_bricks, ...) and only fall
  // back to partial matches when there are none ("deep slate" -> deepslate, ...).
  const scored = wholeWordMatches.length > 0 ? wholeWordMatches : partialMatches;

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      const popularityDifference = (popularity.get(b.name) ?? 0) - (popularity.get(a.name) ?? 0);
      if (popularityDifference !== 0) {
        return popularityDifference;
      }
      return a.name.localeCompare(b.name);
    })
    .map((entry) => entry.name);
}
