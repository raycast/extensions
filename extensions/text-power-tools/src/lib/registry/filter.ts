import { CommandDefinition } from "../types";
import {
  FilterSourceType,
  FilterTarget,
  countOccurrences,
  extractInformation,
  filterLines,
} from "../transforms/filter";

export const filterLinesIncludeCommand: CommandDefinition = {
  id: "textPowerTools.filterLinesInclude",
  title: "Filter Lines (Include)",
  category: "FilterLines",
  kind: "transform",
  keywords: ["grep", "include", "contains", "match", "regex", "copy", "cut"],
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
  ],
  execute: (ctx) =>
    filterLines(ctx.input, ctx.params.filter ?? "", {
      filterType: "include",
      sourceType: (ctx.params.sourceType as FilterSourceType) || "string",
      target: (ctx.params.target as FilterTarget) || "replace",
      settings: ctx.settings,
    }),
};

export const filterLinesExcludeCommand: CommandDefinition = {
  id: "textPowerTools.filterLinesExclude",
  title: "Filter Lines (Exclude)",
  category: "FilterLines",
  kind: "transform",
  keywords: ["grep", "exclude", "remove", "invert", "regex", "copy", "cut"],
  parameters: [
    {
      name: "filter",
      label: "Filter Pattern",
      type: "text",
      placeholder: "Text or regex to exclude...",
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
  ],
  execute: (ctx) =>
    filterLines(ctx.input, ctx.params.filter ?? "", {
      filterType: "exclude",
      sourceType: (ctx.params.sourceType as FilterSourceType) || "string",
      target: (ctx.params.target as FilterTarget) || "replace",
      settings: ctx.settings,
    }),
};

export const clearFilterHistoryCommand: CommandDefinition = {
  id: "textPowerTools.clearFilterHistory",
  title: "Clear Filter & Extract History",
  category: "FilterLines",
  kind: "clearHistory",
  keywords: ["clear", "history", "reset"],
  historyKey:
    "history.filterText-string,history.filterText-regex,history.extractInfo-filter,history.extractInfo-replacement",
  execute: () => ({ output: "", message: "Cleared filter and extract history." }),
};

export const extractInformationCommand: CommandDefinition = {
  id: "textPowerTools.extractInformation",
  title: "Extract Info (Regex)",
  category: "ExtractInfo",
  kind: "transform",
  keywords: ["regex", "extract", "capture", "replace"],
  parameters: [
    {
      name: "filter",
      label: "Filter Regex",
      type: "text",
      placeholder: "e.g. id=(\\d+)",
      required: true,
      historyKey: "history.extractInfo-filter",
    },
    {
      name: "replacement",
      label: "Replacement Rule",
      type: "text",
      placeholder: "e.g. $1",
      required: true,
      historyKey: "history.extractInfo-replacement",
    },
  ],
  execute: (ctx) =>
    extractInformation(ctx.input, ctx.params.filter ?? "", ctx.params.replacement ?? "", ctx.settings, false),
};

export const countOccurrencesCommand: CommandDefinition = {
  id: "textPowerTools.countOccurrences",
  title: "Count Occurrences",
  category: "ExtractInfo",
  kind: "transform",
  keywords: ["uniq", "count", "frequency", "occurrences", "adjacent"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "all",
      options: [
        { title: "All lines", value: "all" },
        { title: "Adjacent duplicates only", value: "adjacent" },
      ],
    },
  ],
  execute: (ctx) => countOccurrences(ctx.input, { onlyAdjacent: ctx.params.mode === "adjacent", openInDetail: false }),
};

export const FILTER_COMMANDS: CommandDefinition[] = [
  filterLinesIncludeCommand,
  filterLinesExcludeCommand,
  clearFilterHistoryCommand,
  extractInformationCommand,
  countOccurrencesCommand,
];
