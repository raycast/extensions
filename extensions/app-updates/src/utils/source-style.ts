import { Color, Icon } from "@raycast/api";
import type { UpdateSource } from "./types";

/** Each source's icon: the menu bar's rows and the widget's accessory. */
export const SOURCE_ICON: Record<UpdateSource, Icon> = {
  cask: Icon.Hammer,
  sparkle: Icon.Globe,
  mas: Icon.AppWindowGrid2x2,
};

/** Each source's colour: Check Updates' tags and the widget's accessory. */
export const SOURCE_COLOR: Record<UpdateSource, Color> = {
  cask: Color.Orange,
  sparkle: Color.Purple,
  mas: Color.Blue,
};
