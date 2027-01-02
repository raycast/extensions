import { Color, type Image } from "@raycast/api";

// Rasterize lucide-static 1.94.0 at 3x because macOS menus can leave stroke-only SVGs blank.
function lucide(name: string, tintColor: Color = Color.PrimaryText): Image {
  return { source: `lucide-${name}.png`, tintColor };
}

export const icons = {
  app: { source: { light: "model-usage.png", dark: "model-usage@dark.png" } },
  // The menu bar uses the outlined Bot in black or white, independent of Raycast's theme.
  bot: { source: { light: "menubar-bot-e.png", dark: "menubar-bot-e@dark.png" } },
  refresh: lucide("refresh-cw"),
  settings: lucide("settings"),
  openExternal: lucide("arrow-up-right"),
  details: lucide("list"),
  clock: lucide("clock"),
  limitReset: lucide("rotate-ccw", Color.SecondaryText),
  moveUp: lucide("arrow-up"),
  moveDown: lucide("arrow-down"),
  reset: lucide("undo-2"),
  metrics: lucide("list-checks"),
  show: lucide("eye"),
  hide: lucide("eye-off"),
  checked: lucide("square-check", Color.Blue),
  unchecked: lucide("square", Color.SecondaryText),
  terminal: lucide("terminal"),
  apiKey: lucide("key-round"),
  openCodeActive: lucide("zap", Color.Green),
  balance: lucide("coins", Color.SecondaryText),
} satisfies Record<string, Image>;
