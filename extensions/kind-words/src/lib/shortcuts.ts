import type { Keyboard } from "@raycast/api";

const isWindows = process.platform === "win32";

/** Go straight before a key in hints: ⌘S and ⇧⌘R on macOS, Ctrl+S and Ctrl+Shift+R on Windows. */
export const MOD = isWindows ? "Ctrl+" : "⌘";
export const MOD_SHIFT = isWindows ? "Ctrl+Shift+" : "⇧⌘";

function mod(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return { macOS: { modifiers: ["cmd"], key }, Windows: { modifiers: ["ctrl"], key } };
}

function modShift(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return { macOS: { modifiers: ["cmd", "shift"], key }, Windows: { modifiers: ["ctrl", "shift"], key } };
}

/** Shortcuts for actions that none of Raycast's common shortcuts describe, so each one is the same in every view. */
export const SHORTCUT = {
  /** Another compliment, question or wording. */
  next: mod("r"),
  browse: mod("b"),
  hide: modShift("h"),
  filterTone: modShift("t"),
  rebuild: modShift("r"),
  rewrite: mod("j"),
  restore: modShift("j"),
} satisfies Record<string, Keyboard.Shortcut>;
