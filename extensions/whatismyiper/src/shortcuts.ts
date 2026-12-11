import { Keyboard } from "@raycast/api";

/** ⌘⇧<key> on macOS, Ctrl+Shift+<key> on Windows. */
export function modShift(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return {
    macOS: { modifiers: ["cmd", "shift"], key },
    Windows: { modifiers: ["ctrl", "shift"], key },
  };
}
