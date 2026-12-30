import { parseIntParam } from "../../params";
import { JsonSortIndent, sortJsonKeys } from "../../transforms/sort/jsonKeys";
import { CommandDefinition } from "../../types";

export const sortJsonKeysCommand: CommandDefinition = {
  id: "textPowerTools.sortJsonKeys",
  cliName: "cmd-sort-json-keys",
  lineBased: false,
  title: "Sort JSON Keys",
  category: "Sort",
  kind: "transform",
  customView: "optionList",
  keywords: ["sort", "json", "keys", "object", "recursive", "minify"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "ascending",
      options: [
        { title: "Ascending", value: "ascending" },
        { title: "Descending", value: "descending" },
      ],
    },
    {
      name: "indent",
      label: "Indentation",
      type: "select",
      defaultValue: "2",
      options: [
        { title: "2 spaces", value: "2" },
        { title: "4 spaces", value: "4" },
        { title: "Minify", value: "minify" },
      ],
    },
    { name: "priority", label: "First Keys (comma-separated)", type: "text", inline: false },
    { name: "depth", label: "Maximum Depth", type: "number", placeholder: "All levels", inline: false },
  ],
  execute: (ctx) => ({
    output: sortJsonKeys(
      ctx.input,
      ctx.params.direction === "descending" ? "descending" : "ascending",
      (ctx.params.indent as JsonSortIndent) || "2",
      ctx.params.priority
        ?.split(",")
        .map((key) => key.trim())
        .filter(Boolean),
      parseIntParam(ctx.params.depth, Infinity, "Depth"),
    ),
  }),
};
