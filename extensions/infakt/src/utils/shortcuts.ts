import { Keyboard } from "@raycast/api";

// Shortcuts without an equivalent in Keyboard.Shortcut.Common.
export const Shortcuts = {
  CopyId: {
    macOS: { modifiers: ["cmd", "shift"], key: "." },
    Windows: { modifiers: ["ctrl", "shift"], key: "." },
  },
  CopyDetail: {
    macOS: { modifiers: ["opt", "shift"], key: "." },
    Windows: { modifiers: ["alt", "shift"], key: "." },
  },
  CreateInvoice: {
    macOS: { modifiers: ["cmd", "shift"], key: "n" },
    Windows: { modifiers: ["ctrl", "shift"], key: "n" },
  },
  SendMail: {
    macOS: { modifiers: ["cmd", "shift"], key: "s" },
    Windows: { modifiers: ["ctrl", "shift"], key: "m" },
  },
  CopyClientLink: {
    macOS: { modifiers: ["cmd", "shift"], key: "l" },
    Windows: { modifiers: ["ctrl", "shift"], key: "l" },
  },
  SendToKsef: {
    macOS: { modifiers: ["cmd", "shift"], key: "k" },
    Windows: { modifiers: ["ctrl", "shift"], key: "k" },
  },
  SetAsPaid: {
    macOS: { modifiers: ["cmd", "shift"], key: "d" },
    Windows: { modifiers: ["ctrl", "shift"], key: "d" },
  },
  AddNote: {
    macOS: { modifiers: ["cmd", "shift"], key: "a" },
    Windows: { modifiers: ["ctrl", "shift"], key: "a" },
  },
  AddLine: {
    macOS: { modifiers: ["cmd", "shift"], key: "a" },
    Windows: { modifiers: ["ctrl", "shift"], key: "a" },
  },
  RemoveLine: {
    macOS: { modifiers: ["cmd", "shift"], key: "d" },
    Windows: { modifiers: ["ctrl", "shift"], key: "d" },
  },
} satisfies Record<string, Keyboard.Shortcut>;
