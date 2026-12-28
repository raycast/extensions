import { Keyboard } from "@raycast/api";

export const SHORTCUTS: Record<"changeBusiness" | "draftReply" | "draftWithInstructions", Keyboard.Shortcut> = {
  changeBusiness: { macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } },
  draftReply: { macOS: { modifiers: ["cmd", "shift"], key: "r" }, Windows: { modifiers: ["ctrl", "shift"], key: "r" } },
  draftWithInstructions: {
    macOS: { modifiers: ["cmd", "shift"], key: "i" },
    Windows: { modifiers: ["ctrl", "shift"], key: "i" },
  },
};
