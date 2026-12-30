import type { Keyboard } from "@raycast/api";

// Both systems are named because Raycast can't tell what "cmd" means on Windows.

export const COPY_URL_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "c" },
  Windows: { modifiers: ["ctrl"], key: "c" },
};

export const COPY_TITLE_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "c" },
  Windows: { modifiers: ["ctrl", "shift"], key: "c" },
};

export const REFRESH_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "r" },
  Windows: { modifiers: ["ctrl"], key: "r" },
};
