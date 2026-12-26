import { CommandDefinition } from "../types";

export const pasteTextSlotCommand: CommandDefinition = {
  id: "textPowerTools.pasteTextSlot",
  title: "Paste Text Slot",
  category: "TextSlot",
  kind: "pasteSlot",
  keywords: ["slot", "paste", "snippet", "clipboard"],
  parameters: [
    {
      name: "slot",
      label: "Slot",
      type: "select",
      defaultValue: "1",
      requireInlineSelection: true,
      options: [1, 2, 3, 4, 5].map((n) => ({ title: `Slot ${n}`, value: String(n) })),
    },
  ],
};

export const setTextSlotCommand: CommandDefinition = {
  id: "textPowerTools.setTextSlot",
  title: "Set Text Slot",
  category: "TextSlot",
  kind: "setSlot",
  keywords: ["slot", "save", "store", "snippet"],
  parameters: [
    {
      name: "slot",
      label: "Slot",
      type: "select",
      defaultValue: "1",
      requireInlineSelection: true,
      options: [1, 2, 3, 4, 5].map((n) => ({ title: `Slot ${n}`, value: String(n) })),
    },
    { name: "content", label: "Content (blank = selection)", type: "text", required: false },
  ],
};

export const SLOT_COMMANDS: CommandDefinition[] = [pasteTextSlotCommand, setTextSlotCommand];
