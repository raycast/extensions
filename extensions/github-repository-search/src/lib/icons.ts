import { Color, type Image } from "@raycast/api";

/** A GitHub Octicon from assets/, tinted to follow the light/dark theme. */
export function octicon(name: string): Image.ImageLike {
  return { source: `octicon-${name}.svg`, tintColor: Color.PrimaryText };
}
