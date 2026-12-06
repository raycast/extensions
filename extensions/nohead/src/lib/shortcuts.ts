import type { Keyboard } from "@raycast/api"

/** Command on macOS and Control on Windows, with Shift or Option/Alt. */
export function shortcut(
  key: Keyboard.KeyEquivalent,
  extra?: "shift" | "opt"
): Keyboard.Shortcut {
  return {
    macOS: { modifiers: extra ? ["cmd", extra] : ["cmd"], key },
    Windows: {
      modifiers: extra ? ["ctrl", extra === "opt" ? "alt" : "shift"] : ["ctrl"],
      key,
    },
  }
}
