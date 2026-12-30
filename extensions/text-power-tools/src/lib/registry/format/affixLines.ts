import { AffixVariablesMode, affixLines } from "../../transforms/format/affix";
import { CommandDefinition } from "../../types";

export const affixLinesCommand: CommandDefinition = {
  id: "textPowerTools.affixLines",
  cliName: "cmd-affix-lines",
  title: "Affix / Wrap Lines",
  category: "Format",
  kind: "transform",
  keywords: ["prefix", "suffix", "prepend", "append", "wrap", "quote", "affix", "number", "template"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "prefix",
      requireInlineSelection: true,
      options: [
        { title: "Prefix only", value: "prefix" },
        { title: "Suffix only", value: "suffix" },
        { title: "Wrap (same text)", value: "both" },
        { title: "Wrap (prefix & suffix)", value: "wrap" },
      ],
    },
    { name: "prefix", label: "Text / Prefix", type: "text", required: true, placeholder: "Prefix or wrapper" },
    { name: "suffix", label: "Suffix (for Wrap mode)", type: "text", required: false, placeholder: "Closing text" },
    {
      name: "useVariables",
      label: "Template Variables",
      type: "select",
      defaultValue: "auto",
      inline: false,
      options: [
        { title: "Expand {{n}}, {{line}}, {{text}}", value: "auto" },
        { title: "Literal text", value: "literal" },
      ],
    },
    {
      name: "skipEmptyLines",
      label: "Skip Empty / Whitespace Lines",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (modify all lines)", value: "no" },
        { title: "Yes (leave blank lines unchanged)", value: "yes" },
      ],
    },
  ],
  execute: (ctx) => {
    const mode = ctx.params.mode || "prefix";
    const text = ctx.params.prefix ?? "";
    const suffix = ctx.params.suffix ?? "";
    const useVariables: AffixVariablesMode = ctx.params.useVariables === "literal" ? "literal" : "auto";
    const skipEmptyLines = ctx.params.skipEmptyLines === "yes";
    if (mode === "suffix") {
      return { output: affixLines(ctx.input, "", text, useVariables, skipEmptyLines) };
    }
    if (mode === "both") {
      return { output: affixLines(ctx.input, text, text, useVariables, skipEmptyLines) };
    }
    if (mode === "wrap") {
      return { output: affixLines(ctx.input, text, suffix, useVariables, skipEmptyLines) };
    }
    return { output: affixLines(ctx.input, text, "", useVariables, skipEmptyLines) };
  },
};
