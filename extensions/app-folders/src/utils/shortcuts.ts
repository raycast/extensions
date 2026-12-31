import { Keyboard } from "@raycast/api";

export const SHORTCUTS = {
  openAll: {
    macOS: { modifiers: ["cmd", "shift"], key: "return" },
    Windows: { modifiers: ["ctrl", "shift"], key: "return" },
  },
  quitApp: {
    macOS: { modifiers: ["opt"], key: "q" },
    Windows: { modifiers: ["alt"], key: "q" },
  },
  quitAll: {
    macOS: { modifiers: ["opt", "shift"], key: "q" },
    Windows: { modifiers: ["alt", "shift"], key: "q" },
  },
  addApps: {
    macOS: { modifiers: ["cmd", "shift"], key: "a" },
    Windows: { modifiers: ["ctrl", "shift"], key: "a" },
  },
  addUrl: {
    macOS: { modifiers: ["cmd"], key: "u" },
    Windows: { modifiers: ["ctrl"], key: "u" },
  },
  createQuicklink: {
    macOS: { modifiers: ["cmd", "shift"], key: "l" },
    Windows: { modifiers: ["ctrl", "shift"], key: "l" },
  },
  createFromRunning: {
    macOS: { modifiers: ["cmd", "shift"], key: "n" },
    Windows: { modifiers: ["ctrl", "shift"], key: "n" },
  },
  duplicateFolder: {
    macOS: { modifiers: ["cmd"], key: "d" },
    Windows: { modifiers: ["ctrl", "shift"], key: "d" },
  },
  editItem: {
    macOS: { modifiers: ["cmd", "shift"], key: "e" },
    Windows: { modifiers: ["ctrl", "shift"], key: "e" },
  },
  sortItems: {
    macOS: { modifiers: ["cmd", "shift"], key: "s" },
    Windows: { modifiers: ["ctrl", "shift"], key: "s" },
  },
  moveLeft: {
    macOS: { modifiers: ["cmd", "opt"], key: "arrowLeft" },
    Windows: { modifiers: ["ctrl", "alt"], key: "arrowLeft" },
  },
  moveRight: {
    macOS: { modifiers: ["cmd", "opt"], key: "arrowRight" },
    Windows: { modifiers: ["ctrl", "alt"], key: "arrowRight" },
  },
  toggleViewMode: {
    macOS: { modifiers: ["cmd", "shift"], key: "g" },
    Windows: { modifiers: ["ctrl", "shift"], key: "g" },
  },
  toggleShortcutHints: {
    macOS: { modifiers: ["cmd", "shift"], key: "h" },
    Windows: { modifiers: ["ctrl", "shift"], key: "h" },
  },
  pastePrimary: {
    macOS: { modifiers: ["cmd", "shift"], key: "v" },
    Windows: { modifiers: ["ctrl", "shift"], key: "v" },
  },
  pasteSecondary: {
    macOS: { modifiers: ["opt", "cmd"], key: "v" },
    Windows: { modifiers: ["ctrl", "alt"], key: "v" },
  },
  resetIcon: {
    macOS: { modifiers: ["cmd", "shift"], key: "r" },
    Windows: { modifiers: ["ctrl", "shift"], key: "r" },
  },
  done: {
    macOS: { modifiers: ["cmd"], key: "d" },
    Windows: { modifiers: ["ctrl"], key: "d" },
  },
} satisfies Record<string, Keyboard.Shortcut>;

export function quickNumberShortcut(n: number): Keyboard.Shortcut {
  const key = String(n) as Keyboard.KeyEquivalent;
  return {
    macOS: { modifiers: ["cmd"], key },
    Windows: { modifiers: ["ctrl"], key },
  };
}
