import { parseCount } from "../../params";
import { ListDelimiter, ListUniqueMode, generateRandomFromList } from "../../transforms/generate/randomFromList";
import { CommandDefinition } from "../../types";

export const generateRandomFromListCommand: CommandDefinition = {
  id: "textPowerTools.generateRandomFromList",
  cliName: "cmd-generate-random-from-list",
  title: "Generate Random from List",
  category: "Generate",
  kind: "generate",
  keywords: ["random", "choice", "pick", "list", "line", "comma"],
  parameters: [
    {
      name: "items",
      label: "Items",
      type: "text",
      multiline: true,
      placeholder: "foo, bar, baz",
      required: true,
      historyKey: "history.generateItems-fromRandomUserInput",
    },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
    {
      name: "delimiter",
      label: "Delimiter",
      type: "select",
      defaultValue: "comma",
      inline: false,
      options: [
        { title: "Comma-separated", value: "comma" },
        { title: "One item per line", value: "line" },
      ],
    },
    {
      name: "uniqueMode",
      label: "Unique Mode",
      type: "select",
      defaultValue: "none",
      inline: false,
      options: [
        { title: "None (allow repeats)", value: "none" },
        { title: "Unique row (no repeated positions)", value: "uniqueRow" },
        { title: "Unique value (deduplicate items first)", value: "uniqueValue" },
      ],
    },
  ],
  execute: (ctx) => {
    const rawUnique = ctx.params.uniqueMode;
    const uniqueMode: ListUniqueMode = rawUnique === "uniqueRow" || rawUnique === "uniqueValue" ? rawUnique : "none";
    return {
      output: generateRandomFromList(
        ctx.params.items ?? "",
        parseCount(ctx.params.count),
        ctx.params.delimiter === "line" ? ("line" as ListDelimiter) : "comma",
        uniqueMode,
      ),
    };
  },
};
