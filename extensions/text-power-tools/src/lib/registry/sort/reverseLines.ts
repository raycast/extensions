import { parseIntParam } from "../../params";
import { reverseLines } from "../../transforms/sort/basic";
import { CommandDefinition } from "../../types";

export const reverseLinesCommand: CommandDefinition = {
  id: "textPowerTools.reverseLines",
  cliName: "cmd-reverse-lines",
  title: "Reverse Lines",
  category: "Sort",
  kind: "transform",
  instant: true,
  parameters: [
    {
      name: "scope",
      label: "Reverse",
      type: "select",
      defaultValue: "all",
      inline: false,
      options: [
        { title: "All Lines", value: "all" },
        { title: "Within Each Paragraph", value: "paragraphs" },
      ],
    },
    {
      name: "fixedHeaderLines",
      label: "Fixed Header Lines",
      type: "number",
      defaultValue: "0",
      placeholder: "0",
      inline: false,
    },
    {
      name: "fixedFooterLines",
      label: "Fixed Footer Lines",
      type: "number",
      defaultValue: "0",
      placeholder: "0",
      inline: false,
    },
  ],
  keywords: ["reverse", "invert", "order"],
  execute: (ctx) => {
    const fixedHeaderLines = parseIntParam(ctx.params.fixedHeaderLines, 0, "Fixed header lines");
    const fixedFooterLines = parseIntParam(ctx.params.fixedFooterLines, 0, "Fixed footer lines");
    if (fixedHeaderLines < 0) {
      throw new Error("Fixed header lines must be a non-negative integer.");
    }
    if (fixedFooterLines < 0) {
      throw new Error("Fixed footer lines must be a non-negative integer.");
    }
    return {
      output: reverseLines(ctx.input, ctx.params.scope === "paragraphs", fixedHeaderLines, fixedFooterLines),
    };
  },
};
