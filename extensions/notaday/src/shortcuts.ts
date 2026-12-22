import { Keyboard } from "@raycast/api";

type Key = Keyboard.KeyEquivalent;

// The primary modifier is Command on macOS and Control on Windows.
export function primaryShortcut(key: Key, withShift = false): Keyboard.Shortcut {
  return {
    macOS: { modifiers: withShift ? ["cmd", "shift"] : ["cmd"], key },
    Windows: { modifiers: withShift ? ["ctrl", "shift"] : ["ctrl"], key },
  };
}
