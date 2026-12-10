import type { Keyboard } from "@raycast/api";

/** Platform-specific shortcut: Cmd on macOS, Ctrl on Windows. */
export function mod(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return {
    macOS: { modifiers: ["cmd"], key },
    Windows: { modifiers: ["ctrl"], key },
  };
}
