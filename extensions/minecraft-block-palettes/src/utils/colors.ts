import { normalizeQuery } from "./blocks";

/** The color filters supported by Block Palettes (`all_palettes.php?color=...`). */
export const PALETTE_COLORS = ["red", "orange", "yellow", "green", "blue", "purple", "black", "white"] as const;

export type PaletteColor = (typeof PALETTE_COLORS)[number];

const COLOR_QUERY_PATTERN = new RegExp(`^(${PALETTE_COLORS.join("|")})(?:_colou?rs?)?$`);

/**
 * Returns the site's color filter when a search query names one of its colors ("purple",
 * "Purple Color", "red colours"), so typing a color uses the same filter as the website.
 * Returns null for any other query, which is treated as a block search.
 */
export function getColorForQuery(query: string): PaletteColor | null {
  const match = COLOR_QUERY_PATTERN.exec(normalizeQuery(query));
  return match ? (match[1] as PaletteColor) : null;
}
