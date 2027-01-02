import { Keyboard } from "@raycast/api";

// ⌘ on macOS, Ctrl on Windows.
export function commandShortcut(key: Keyboard.KeyEquivalent, withShift = false): Keyboard.Shortcut {
  const extra: Keyboard.KeyModifier[] = withShift ? ["shift"] : [];
  return { macOS: { modifiers: ["cmd", ...extra], key }, Windows: { modifiers: ["ctrl", ...extra], key } };
}
