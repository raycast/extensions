import { Keyboard } from "@raycast/api";

export function shortcut(key: Keyboard.KeyEquivalent, shift?: "shift"): Keyboard.Shortcut {
  const more = shift ? [shift] : [];
  return { macOS: { modifiers: ["cmd", ...more], key }, Windows: { modifiers: ["ctrl", ...more], key } };
}

export const DETAILS: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "d" },
  Windows: { modifiers: ["ctrl", "shift"], key: "d" },
};
