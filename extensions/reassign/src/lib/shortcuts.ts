import type { Keyboard } from "@raycast/api";

type Keys = { modifiers: Keyboard.KeyModifier[]; key: Keyboard.KeyEquivalent };

const WINDOWS_MODIFIER: Partial<Record<Keyboard.KeyModifier, Keyboard.KeyModifier>> = { cmd: "ctrl", opt: "alt" };

/**
 * Give a shortcut for macOS and for Windows. Raycast docs tell us to set both platforms for "cmd" and "ctrl".
 * Without `windows`, Windows gets the macOS keys with cmd → ctrl and opt → alt.
 */
export function crossShortcut(macOS: Keys, windows?: Keys): Keyboard.Shortcut {
  return {
    macOS,
    Windows: windows ?? { modifiers: macOS.modifiers.map((m) => WINDOWS_MODIFIER[m] ?? m), key: macOS.key },
  };
}
