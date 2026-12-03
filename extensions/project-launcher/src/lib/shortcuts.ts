import { Keyboard } from "@raycast/api";

/**
 * Raycast treats `cmd`, `ctrl` and `windows` as ambiguous modifiers: a shortcut
 * built from them has to declare both platforms, otherwise it does not bind on
 * Windows. Every custom shortcut therefore goes through `platformShortcut`,
 * which mirrors macOS `cmd`/`opt` onto Windows `ctrl`/`alt`.
 */
const WINDOWS_MODIFIERS: Partial<Record<Keyboard.KeyModifier, Keyboard.KeyModifier>> = {
  cmd: "ctrl",
  opt: "alt",
};

function platformShortcut(key: Keyboard.KeyEquivalent, modifiers: Keyboard.KeyModifier[]): Keyboard.Shortcut {
  return {
    macOS: { key, modifiers },
    Windows: { key, modifiers: modifiers.map((modifier) => WINDOWS_MODIFIERS[modifier] ?? modifier) },
  };
}

/** Shortcuts of every action, mapped per platform. */
export const Shortcut = {
  OpenInEditor: platformShortcut("e", ["cmd"]),
  OpenInAlternateEditor: platformShortcut("e", ["cmd", "shift"]),
  OpenInTerminal: platformShortcut("t", ["cmd"]),
  OpenInEditorAndTerminal: platformShortcut("o", ["cmd", "shift"]),
  RevealInFileManager: platformShortcut("f", ["cmd"]),
  OpenWith: platformShortcut("o", ["cmd"]),
  CopyPath: platformShortcut("c", ["cmd", "shift"]),
  CopyRemoteUri: platformShortcut("u", ["cmd", "shift"]),
  CopyName: platformShortcut(".", ["cmd", "shift"]),
  Pin: platformShortcut("p", ["cmd", "shift"]),
  // The common shortcuts already ship platform-specific bindings.
  Refresh: Keyboard.Shortcut.Common.Refresh,
  Remove: Keyboard.Shortcut.Common.Remove,
} satisfies Record<string, Keyboard.Shortcut>;
