import { Color, Icon, type Image } from "@raycast/api";
import type { InstallState } from "../utils/installState";
import { previewPath, type PreviewState } from "../utils/preview";
import type { Family, StyleKey } from "../types/catalog";

/** One black outline, tinted per theme by Raycast. */
export const TINT = { light: "#000000", dark: "#FFFFFF", adjustContrast: false };

/** A tile's image: the drawn preview, a text icon when it can't be drawn, or an ellipsis while it renders. */
export function previewContent(
  family: Family,
  state: PreviewState | undefined,
  { style, tint = TINT }: { style?: StyleKey; tint?: Color.ColorLike } = {},
): Image.ImageLike {
  if (state === "ready") return { source: previewPath(family, style), tintColor: tint };
  return { source: state === "failed" ? Icon.Text : Icon.Ellipsis, tintColor: Color.SecondaryText };
}

/** The install-state icon shown on a tile and on a Manage row. */
export function stateBadge(state: InstallState): { source: Icon; tintColor: Color; tooltip: string } {
  if (state.kind === "system")
    return {
      source: Icon.Folder,
      tintColor: Color.Blue,
      tooltip: state.homebrew.length > 0 ? "Managed by Homebrew: always on" : "In ~/Library/Fonts: always on",
    };
  if (state.outdated) return { source: Icon.ArrowUpCircle, tintColor: Color.Orange, tooltip: "Update available" };
  if (state.active === undefined)
    return { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText, tooltip: "Status unknown" };
  return state.active
    ? { source: Icon.CircleProgress100, tintColor: Color.Green, tooltip: "Active" }
    : { source: Icon.Circle, tintColor: Color.SecondaryText, tooltip: "Inactive" };
}
