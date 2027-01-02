import { parseIntParam } from "../../params";
import { keepRandomLines } from "../../transforms/count/randomLines";
import { CommandDefinition } from "../../types";

export const keepRandomLinesCommand: CommandDefinition = {
  id: "textPowerTools.keepRandomLines",
  cliName: "cmd-keep-random-lines",
  lineBased: true,
  title: "Keep Random Lines",
  category: "Count",
  kind: "transform",
  keywords: ["sample", "random", "percentage", "lines"],
  parameters: [
    {
      name: "unit",
      label: "Unit",
      type: "select",
      defaultValue: "integer",
      options: [
        { title: "Number of lines", value: "integer" },
        { title: "Percentage (1–99%)", value: "percentage" },
      ],
    },
    { name: "amount", label: "Amount", type: "number", placeholder: "5 (or 50 for %)", required: false },
    {
      name: "header",
      label: "First Row",
      type: "select",
      inline: false,
      defaultValue: "include",
      options: [
        { title: "Sample", value: "include" },
        { title: "Keep Header", value: "keep" },
      ],
    },
    { name: "groupColumn", label: "Sample per CSV Column (1-based)", type: "number", inline: false },
  ],
  execute: (ctx) => {
    const unit = ctx.params.unit === "percentage" ? "percentage" : "integer";
    const fallback = unit === "percentage" ? 50 : 5;
    return {
      output: keepRandomLines(
        ctx.input,
        parseIntParam(ctx.params.amount, fallback, "Amount"),
        unit,
        ctx.params.header === "keep",
        ctx.params.groupColumn ? parseIntParam(ctx.params.groupColumn, 1, "Group column") : undefined,
      ),
    };
  },
};
