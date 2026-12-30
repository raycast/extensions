import { parseIntParam } from "../../params";
import { trimLines } from "../../transforms/sanitize/trim";
import { CommandDefinition } from "../../types";

export const trimLinesCommand: CommandDefinition = {
  id: "textPowerTools.trimLines",
  cliName: "cmd-trim-lines",
  title: "Trim Lines",
  category: "Sanitize",
  kind: "transform",
  customView: "optionList",
  keywords: ["trim", "leading", "trailing", "whitespace", "strip"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "both",
      options: [
        { title: "Start and end", value: "both" },
        { title: "Start only", value: "start" },
        { title: "End only", value: "end" },
      ],
    },
    {
      name: "chars",
      label: "Characters to Trim",
      type: "text",
      placeholder: "Leave empty for whitespace (e.g. -,)",
      required: false,
      inline: false,
    },
    {
      name: "maxStart",
      label: "Max Leading Chars to Remove (0 = unlimited)",
      type: "number",
      defaultValue: "0",
      placeholder: "0",
      required: false,
      inline: false,
    },
    {
      name: "maxEnd",
      label: "Max Trailing Chars to Remove (0 = unlimited)",
      type: "number",
      defaultValue: "0",
      placeholder: "0",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    const maxStart = parseIntParam(ctx.params.maxStart, 0, "Max start chars");
    const maxEnd = parseIntParam(ctx.params.maxEnd, 0, "Max end chars");
    if (maxStart < 0) {
      throw new Error("Max start chars must be a non-negative integer.");
    }
    if (maxEnd < 0) {
      throw new Error("Max end chars must be a non-negative integer.");
    }
    return {
      output: trimLines(ctx.input, (ctx.params.direction as "start" | "end" | "both") || "both", ctx.params.chars, {
        maxStart,
        maxEnd,
      }),
    };
  },
};
