import { transformTextLines } from "../../transforms/case/textOps";
import { CommandDefinition } from "../../types";

export const reverseTextCommand: CommandDefinition = {
  id: "textPowerTools.reverseText",
  cliName: "cmd-reverse-text",
  title: "Reverse Text",
  category: "ChangeCase",
  kind: "transform",
  instant: true,
  parameters: [
    {
      name: "unit",
      label: "Reverse",
      type: "select",
      defaultValue: "characters",
      inline: false,
      options: [
        { title: "Characters", value: "characters" },
        { title: "Word Order", value: "words" },
      ],
    },
  ],
  keywords: ["reverse", "flip", "backwards"],
  execute: (ctx) => ({
    output: transformTextLines(ctx.input, ctx.params.unit === "words" ? "reverseWords" : "reverse"),
  }),
};
