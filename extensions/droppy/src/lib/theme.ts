import { Color, Icon, Image } from "@raycast/api";

/** Droppy's Clear Sky ultramarine, with the softer periwinkle Droppy uses on dark surfaces. */
export const DroppyBlue: Color.Dynamic = { light: "#1219ED", dark: "#7D88FF", adjustContrast: false };
export const DroppyLavender: Color.Dynamic = { light: "#8486F6", dark: "#C9C9FB", adjustContrast: false };
export const Muted: Color.Dynamic = { light: "#6B6E85", dark: "#9497AA", adjustContrast: false };

/** The official Droppy app icon (assets/extension-icon.png). */
export const DroppyIcon: Image.ImageLike = "extension-icon.png";

/** A Raycast icon in Droppy blue: the one accent the whole extension uses. */
export function tinted(source: Image.Source, tintColor: Color.ColorLike = DroppyBlue): Image.ImageLike {
  return { source, tintColor };
}

export const Glyph = {
  pinned: tinted(Icon.Tack),
  favorite: { source: Icon.Star, tintColor: Color.Yellow } as Image.ImageLike,
  check: { source: Icon.CheckCircle, tintColor: Color.Green } as Image.ImageLike,
  warning: { source: Icon.ExclamationMark, tintColor: Color.Orange } as Image.ImageLike,
  droppy: DroppyIcon,
};
