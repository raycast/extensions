import { CommandDefinition } from "../../types";

export const setTextSlotCommand: CommandDefinition = {
  id: "textPowerTools.setTextSlot",
  cliName: "cmd-set-text-slot",
  title: "Set Text Slot",
  category: "TextSlots",
  kind: "setSlot",
  customView: "textSlots",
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
    { name: "content", label: "Content (blank = selection)", type: "text", required: false, persist: false },
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "replace",
      inline: false,
      options: [
        { title: "Replace", value: "replace" },
        { title: "Append", value: "append" },
      ],
    },
    {
      name: "separator",
      label: "Separator (for append)",
      type: "text",
      defaultValue: "\n",
      required: false,
      inline: false,
    },
  ],
};
