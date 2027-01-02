import type { Keyboard } from "@raycast/api";

export function presetShortcutLabel(position: number, platform = process.platform): string {
  return platform === "win32" ? `Ctrl+${position}` : `⌘${position}`;
}

type ExtraModifier = "shift" | "opt";

/**
 * A shortcut on the platform's primary modifier: ⌘ on macOS, Ctrl on Windows.
 * Prefer Keyboard.Shortcut.Common where a standard shortcut exists.
 */
export function primaryShortcut(key: Keyboard.KeyEquivalent, ...extra: ExtraModifier[]): Keyboard.Shortcut {
  return {
    macOS: { modifiers: ["cmd", ...extra], key },
    Windows: { modifiers: ["ctrl", ...extra.map((m) => (m === "opt" ? "alt" : m))], key },
  };
}
