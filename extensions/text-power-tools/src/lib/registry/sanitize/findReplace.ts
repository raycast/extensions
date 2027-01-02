import { FindReplaceMode, FindReplaceScope, findAndReplace } from "../../transforms/findReplace";
import { CommandDefinition } from "../../types";

function parseFindReplaceMode(raw: string | undefined): FindReplaceMode {
  if (raw === "literalInsensitive" || raw === "regex" || raw === "regexInsensitive" || raw === "regexMultiline") {
    return raw;
  }
  return "literal";
}

function parseFindReplaceScope(raw: string | undefined): FindReplaceScope {
  if (raw === "firstInText" || raw === "firstPerLine") {
    return raw;
  }
  return "all";
}

export const findReplaceCommand: CommandDefinition = {
  id: "textPowerTools.findReplace",
  cliName: "cmd-find-replace",
  title: "Find & Replace",
  category: "Sanitize",
  kind: "transform",
  lineBased: false,
  keywords: ["find", "replace", "search", "substitute", "regex", "sed", "text"],
  parameters: [
    {
      name: "find",
      label: "Find",
      type: "text",
      placeholder: "Search text or regex",
      required: true,
      historyKey: "findReplace.find",
    },
    {
      name: "replace",
      label: "Replace",
      type: "text",
      placeholder: "Replacement (supports \\n, \\t, $1)",
      required: false,
      historyKey: "findReplace.replace",
    },
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "literal",
      options: [
        { title: "Literal (case-sensitive)", value: "literal" },
        { title: "Literal (case-insensitive)", value: "literalInsensitive" },
        { title: "Regex", value: "regex" },
        { title: "Regex (case-insensitive)", value: "regexInsensitive" },
        { title: "Regex (multiline)", value: "regexMultiline" },
      ],
    },
    {
      name: "scope",
      label: "Scope",
      type: "select",
      defaultValue: "all",
      inline: false,
      options: [
        { title: "All matches", value: "all" },
        { title: "First match in text", value: "firstInText" },
        { title: "First match per line", value: "firstPerLine" },
      ],
    },
    {
      name: "wholeWord",
      label: "Whole Word (Unicode & Persian-aware)",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No", value: "no" },
        { title: "Yes", value: "yes" },
      ],
    },
  ],
  execute: (ctx) =>
    findAndReplace(
      ctx.input,
      ctx.params.find ?? "",
      ctx.params.replace ?? "",
      parseFindReplaceMode(ctx.params.mode),
      parseFindReplaceScope(ctx.params.scope),
      ctx.params.wholeWord === "yes",
    ),
};
