import { Color, Icon, Image } from "@raycast/api";
import { LicenceStanding, licenceStanding, licenceSummary } from "./licence";
import { Dye, patternImage } from "./pattern";
import type { Card } from "./types";

/** A picture for a grid tile, with its tooltip. */
type Tile = { value: Image.ImageLike; tooltip: string };

/**
 * The clip when the tile is selected (`playing`), else the still poster, else
 * the pattern in the library's dye. Only one tile plays at a time, because
 * dozens of GIFs at once froze Raycast.
 */
export function tile(card: Card, dye: Dye, playing: boolean): Tile {
  if (!card.available) return { value: UNAVAILABLE, tooltip: "No longer in the index" };
  const picture = (playing && card.preview) || card.poster || patternImage(card.id, dye);
  return { value: { source: picture }, tooltip: card.description ?? card.name };
}

const UNAVAILABLE = { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText };

export const LICENCE_COLORS: Record<LicenceStanding, Color> = {
  permissive: Color.Green,
  restricted: Color.Orange,
  unknown: Color.SecondaryText,
};

/** Permissive is the normal case and needs no icon. */
const LICENCE_ICONS: Record<LicenceStanding, Icon | null> = {
  permissive: null,
  restricted: Icon.Warning,
  unknown: Icon.QuestionMarkCircle,
};

/** A mark on components whose licence needs care, with the reason as its tooltip. */
export function licenceAccessory(card: Card): { icon: Image.ImageLike; tooltip: string } | undefined {
  const standing = licenceStanding(card);
  const icon = LICENCE_ICONS[standing];
  return icon
    ? { icon: { source: icon, tintColor: LICENCE_COLORS[standing] }, tooltip: licenceSummary(card) }
    : undefined;
}
