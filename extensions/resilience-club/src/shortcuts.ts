import { Keyboard } from "@raycast/api";

export const setDeadlineShortcut: Keyboard.Shortcut = {
  macOS: { key: "d", modifiers: ["cmd", "shift"] },
  Windows: { key: "d", modifiers: ["ctrl", "shift"] },
};

export const postponeShortcut: Keyboard.Shortcut = {
  macOS: { key: "t", modifiers: ["cmd", "shift"] },
  Windows: { key: "t", modifiers: ["ctrl", "shift"] },
};

export const moveShortcut: Keyboard.Shortcut = {
  macOS: { key: "m", modifiers: ["cmd", "shift"] },
  Windows: { key: "m", modifiers: ["ctrl", "shift"] },
};

export const createHabitShortcut: Keyboard.Shortcut = {
  macOS: { key: "n", modifiers: ["cmd", "shift"] },
  Windows: { key: "n", modifiers: ["ctrl", "shift"] },
};
