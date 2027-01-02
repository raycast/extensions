import { parseIntParam } from "../../params";
import { CleanWhitespaceMode, cleanWhitespace } from "../../transforms/sanitize/whitespace";
import { CommandDefinition } from "../../types";

export const cleanWhitespaceCommand: CommandDefinition = {
  id: "textPowerTools.cleanWhitespace",
  cliName: "cmd-clean-whitespace",
  lineBased: false,
  title: "Clean Whitespace & Newlines",
  category: "Sanitize",
  kind: "transform",
  customView: "optionList",
  keywords: ["whitespace", "newlines", "collapse", "space", "empty", "blank", "surplus", "lines"],
  parameters: [
    {
      name: "mode",
      label: "Action",
      type: "select",
      defaultValue: "collapseSpaces",
      requireInlineSelection: true,
      options: [
        { title: "Replace whitespace with single space", value: "collapseSpaces" },
        { title: "Replace newlines & whitespace with space", value: "collapseAll" },
        { title: "Remove all whitespace characters", value: "removeWhitespace" },
        { title: "Remove new lines", value: "removeNewLines" },
        { title: "Trim lines and remove new lines", value: "trimAndRemoveNewLines" },
        { title: "Remove all empty lines", value: "removeEmptyAll" },
        { title: "Remove surplus empty lines", value: "removeEmptySurplus" },
        { title: "Remove all blank lines", value: "removeBlankAll" },
        { title: "Remove surplus blank lines", value: "removeBlankSurplus" },
      ],
    },
    {
      name: "maxBlankLines",
      label: "Max Consecutive Blank Lines (surplus modes)",
      type: "number",
      placeholder: "2 (keeps up to 2 blank lines)",
      required: false,
      inline: false,
    },
    {
      name: "preserveMarkdown",
      label: "Preserve Markdown Code Blocks & Line Breaks",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No", value: "no" },
        { title: "Yes", value: "yes" },
      ],
    },
  ],
  execute: (ctx) => {
    const rawMax = ctx.params.maxBlankLines?.trim();
    const maxBlankLines = rawMax ? parseIntParam(rawMax, 0, "Max blank lines") : undefined;
    return {
      output: cleanWhitespace(ctx.input, (ctx.params.mode as CleanWhitespaceMode) || "collapseSpaces", maxBlankLines, {
        preserveMarkdown: ctx.params.preserveMarkdown === "yes",
      }),
    };
  },
};
