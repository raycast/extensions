import { parseIntParam } from "../../params";
import { IndentationMode, convertIndentation } from "../../transforms/convert/indentation";
import { CommandDefinition } from "../../types";

function parseIndentationMode(raw: string | undefined): IndentationMode {
  if (raw === "spacesToTabs" || raw === "reindent" || raw === "dedentCommon") {
    return raw;
  }
  return "tabsToSpaces";
}

export const convertIndentationCommand: CommandDefinition = {
  id: "textPowerTools.convertIndentation",
  cliName: "cmd-convert-indentation",
  title: "Convert Indentation",
  category: "Convert",
  kind: "transform",
  customView: "optionList",
  keywords: ["indent", "indentation", "dedent", "tabs", "spaces", "reindent", "whitespace", "convert"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "tabsToSpaces",
      options: [
        { title: "Tabs → Spaces", value: "tabsToSpaces" },
        { title: "Spaces → Tabs", value: "spacesToTabs" },
        { title: "Re-indent Spaces", value: "reindent" },
        { title: "Dedent Common Indent", value: "dedentCommon" },
      ],
    },
    { name: "fromSize", label: "From Size", type: "number", defaultValue: "2", required: false },
    { name: "toSize", label: "To Size", type: "number", defaultValue: "4", required: false },
  ],
  execute: (ctx) =>
    convertIndentation(
      ctx.input,
      parseIndentationMode(ctx.params.mode),
      parseIntParam(ctx.params.fromSize, 2, "From Size"),
      parseIntParam(ctx.params.toSize, 4, "To Size"),
    ),
};
