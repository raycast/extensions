import { separateWords } from "../../transforms/case/textOps";
import { CommandDefinition } from "../../types";

export const separateWordsCommand: CommandDefinition = {
  id: "textPowerTools.separateWords",
  cliName: "cmd-separate-words",
  title: "Separate Words",
  category: "ChangeCase",
  kind: "transform",
  customView: "optionList",
  keywords: ["split", "words", "space", "slash", "backslash", "path"],
  parameters: [
    {
      name: "separator",
      label: "Separator",
      type: "select",
      defaultValue: "space",
      requireInlineSelection: true,
      options: [
        { title: "Spaces", value: "space" },
        { title: "Forward slashes (/)", value: "forwardSlash" },
        { title: "Backslashes (\\)", value: "backslash" },
      ],
    },
    { name: "customSeparator", label: "Custom Separator", type: "text", inline: false },
    {
      name: "digits",
      label: "Numbers",
      type: "select",
      defaultValue: "keep",
      inline: false,
      options: [
        { title: "Keep with Words", value: "keep" },
        { title: "Separate Numbers", value: "split" },
      ],
    },
    {
      name: "compoundWords",
      label: "Compound Words Dictionary",
      type: "text",
      placeholder: "OAuth2, GraphQL",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    const sep =
      ctx.params.separator === "forwardSlash" || ctx.params.separator === "backslash" ? ctx.params.separator : "space";
    return {
      output: separateWords(
        ctx.input,
        sep,
        ctx.params.customSeparator,
        ctx.params.digits === "split",
        ctx.params.compoundWords,
      ),
    };
  },
};
