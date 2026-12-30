import type { Keyboard } from "@raycast/api";

/** The same shortcut on both platforms: ⌘ on macOS becomes Ctrl on Windows. */
function both(modifiers: Keyboard.KeyModifier[], key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return {
    macOS: { modifiers, key },
    Windows: { modifiers: modifiers.map((modifier) => (modifier === "cmd" ? "ctrl" : modifier)), key },
  };
}

// raycast.md § 5.1. ⌘R asks the site for fresh data (Refresh Site); reloading
// a list from ConstellaWP uses ⌘⇧R.
export const Shortcuts = {
  RunBackup: both(["cmd"], "b"),
  UpdateEverything: both(["cmd"], "u"),
  ViewUpdates: both(["cmd", "shift"], "u"),
  ViewBackups: both(["cmd", "shift"], "b"),
  ViewPlugins: both(["cmd", "shift"], "p"),
  RefreshSite: both(["cmd"], "r"),
  ViewActivity: both(["cmd", "shift"], "j"),
  OpenSite: both(["cmd"], "o"),
  OpenAdmin: both(["cmd", "shift"], "a"),
  CopyUrl: both(["cmd", "shift"], "c"),
  Reload: both(["cmd", "shift"], "r"),
  Retry: both(["cmd"], "r"),
  CopyError: both(["cmd", "shift"], "e"),
  OpenApiTokens: both(["cmd", "shift"], "o"),
  SetDefault: both(["cmd", "shift"], "d"),
  OtherSites: both(["cmd", "shift"], "f"),
};
