import type { Color } from "@raycast/api";

/** Maps a Finder tag color code (0=none, 1=gray, 2=green, 3=purple, 4=blue, 5=yellow, 6=red, 7=orange) to a Raycast color value. */
export function tagColor(colorCode: number): Color {
  switch (colorCode) {
    case 2:
      return "raycast-green" as Color;
    case 3:
      return "raycast-purple" as Color;
    case 4:
      return "raycast-blue" as Color;
    case 5:
      return "raycast-yellow" as Color;
    case 6:
      return "raycast-red" as Color;
    case 7:
      return "raycast-orange" as Color;
    default:
      return "raycast-secondary-text" as Color;
  }
}
