import { Keyboard } from "@raycast/api";

type Mod = "cmd" | "shift" | "opt" | "ctrl";

const ON_WINDOWS: Record<Mod, Keyboard.KeyModifier> = { cmd: "ctrl", opt: "alt", shift: "shift", ctrl: "ctrl" };

/** One shortcut for both platforms: ⌘ becomes Ctrl and ⌥ becomes Alt on Windows. */
export function shortcut(modifiers: Mod[], key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return {
    macOS: { modifiers, key },
    Windows: { modifiers: modifiers.map((m) => ON_WINDOWS[m]), key },
  };
}
