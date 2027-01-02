import { alignToSeparator } from "../../transforms/format/align";
import { CommandDefinition } from "../../types";

export const alignToSeparatorCommand: CommandDefinition = {
  id: "textPowerTools.alignToSeparator",
  cliName: "cmd-align-to-separator",
  title: "Align to Separator",
  category: "Format",
  kind: "transform",
  keywords: ["align", "separator", "equals", "colon", "columns", "indent"],
  parameters: [
    { name: "separator", label: "Separator", type: "text", required: true, placeholder: "= : =>" },
    {
      name: "occurrence",
      label: "Occurrence",
      type: "select",
      defaultValue: "first",
      options: [
        { title: "First occurrence", value: "first" },
        { title: "All occurrences", value: "all" },
      ],
    },
    {
      name: "padding",
      label: "Padding",
      type: "select",
      defaultValue: "padded",
      options: [
        { title: "Pad around separator", value: "padded" },
        { title: "Compact", value: "compact" },
      ],
    },
    {
      name: "ignoreQuoted",
      label: "Ignore Quoted Separators",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (match everywhere)", value: "no" },
        { title: "Yes (skip inside quotes)", value: "yes" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: alignToSeparator(
      ctx.input,
      ctx.params.separator ?? "",
      ctx.params.occurrence === "all" ? "all" : "first",
      ctx.params.padding === "compact" ? "compact" : "padded",
      ctx.params.ignoreQuoted === "yes",
    ),
  }),
};
