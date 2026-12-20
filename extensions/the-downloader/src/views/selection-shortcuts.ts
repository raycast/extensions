import { Keyboard } from "@raycast/api";

// The shortcuts of the views that pick several things to download (Download Links, Pick Items), so they agree.

export const SELECT_ALL: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "a" },
  Windows: { modifiers: ["ctrl", "shift"], key: "a" },
};
export const DESELECT_ALL: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "d" },
  Windows: { modifiers: ["ctrl", "shift"], key: "d" },
};
