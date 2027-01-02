import { CommandDefinition } from "../../types";

export const pasteTextSlotCommand: CommandDefinition = {
  id: "textPowerTools.pasteTextSlot",
  cliName: "cmd-paste-text-slot",
  title: "Paste Text Slot",
  category: "TextSlots",
  kind: "pasteSlot",
  customView: "textSlots",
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
