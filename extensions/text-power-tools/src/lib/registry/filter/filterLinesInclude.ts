import { parseIntParam } from "../../params";
import { FilterMatchLogic, FilterSourceType, FilterTarget, filterLines } from "../../transforms/filter";
import { CommandDefinition } from "../../types";

export const filterLinesIncludeCommand: CommandDefinition = {
  id: "textPowerTools.filterLinesInclude",
  cliName: "cmd-filter-lines-include",
  title: "Filter Lines (Include)",
  category: "Filter",
  kind: "transform",
  keywords: ["grep", "include", "contains", "match", "regex", "copy", "cut", "context"],
  parameters: [
    {
      name: "filter",
      label: "Filter Pattern",
      type: "text",
      placeholder: "Text or regex to match...",
      required: true,
      historyKey: "history.filterText-string",
    },
    {
      name: "sourceType",
      label: "Match Mode",
      type: "select",
      defaultValue: "string",
      options: [
        { title: "String", value: "string" },
        { title: "Regex (grep)", value: "regex" },
      ],
    },
    {
      name: "target",
      label: "Action",
      type: "select",
      defaultValue: "replace",
      options: [
        { title: "Filter result", value: "replace" },
        { title: "Copy matching lines", value: "copy" },
        { title: "Cut matching lines", value: "cut" },
      ],
    },
    {
      name: "contextBefore",
      label: "Context Before (lines)",
      type: "number",
      defaultValue: "0",
      placeholder: "0",
      required: false,
      inline: false,
    },
    {
      name: "contextAfter",
      label: "Context After (lines)",
      type: "number",
      defaultValue: "0",
      placeholder: "0",
      required: false,
      inline: false,
    },
    {
      name: "extraPatterns",
      label: "Additional Patterns (one per line)",
      type: "text",
      multiline: true,
      required: false,
      inline: false,
      placeholder: "Optional extra patterns, one per line...",
    },
    {
      name: "matchLogic",
      label: "Multiple Pattern Logic",
      type: "select",
      defaultValue: "all",
      inline: false,
      options: [
        { title: "Match ALL patterns (AND)", value: "all" },
        { title: "Match ANY pattern (OR)", value: "any" },
      ],
    },
  ],
  execute: (ctx) => {
    const extraPatterns = ctx.params.extraPatterns
      ? ctx.params.extraPatterns.split(/\r?\n/).filter((p) => p.length > 0)
      : undefined;
    const matchLogic: FilterMatchLogic = ctx.params.matchLogic === "any" ? "any" : "all";
    return filterLines(ctx.input, ctx.params.filter ?? "", {
      filterType: "include",
      sourceType: (ctx.params.sourceType as FilterSourceType) || "string",
      target: (ctx.params.target as FilterTarget) || "replace",
      settings: ctx.settings,
      contextBefore: parseIntParam(ctx.params.contextBefore, 0, "Context before"),
      contextAfter: parseIntParam(ctx.params.contextAfter, 0, "Context after"),
      extraPatterns,
      matchLogic,
    });
  },
};
