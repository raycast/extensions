import { CommandDefinition, joinLines, splitLinesPreserveEmpty } from "../types";
import {
  keepOnly,
  keepRandomLines,
  removeAnsiEscapeCodes,
  removeControlCharacters,
  removeDuplicates,
  removeEmptyOrBlankLines,
  removeNewLines,
  repeatText,
  replaceNewLinesAndWhitespaceWithSingleSpace,
  replaceWhitespaceWithSingleSpace,
} from "../transforms/remove";

function parseIntParam(raw: string | undefined, fallback: number, label: string): number {
  const val = raw === undefined || raw === "" ? fallback : Number.parseInt(raw, 10);
  if (Number.isNaN(val)) {
    throw new Error(`${label} must be a valid integer.`);
  }
  return val;
}

export const repeatTextCommand: CommandDefinition = {
  id: "textPowerTools.repeatText",
  title: "Repeat Text",
  category: "Selection",
  kind: "transform",
  keywords: ["duplicate", "repeat", "double", "multiply"],
  parameters: [
    { name: "repeatCount", label: "Repeat Count (≥ 2)", type: "number", defaultValue: "2", required: false },
  ],
  execute: (ctx) => ({ output: repeatText(ctx.input, parseIntParam(ctx.params.repeatCount, 2, "Repeat count")) }),
};

export const removeDuplicatesCommand: CommandDefinition = {
  id: "textPowerTools.removeDuplicates",
  title: "Remove Duplicate Lines",
  category: "Remove",
  kind: "transform",
  keywords: ["uniq", "dedupe", "unique", "adjacent"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "all",
      options: [
        { title: "All duplicates", value: "all" },
        { title: "Adjacent duplicates only", value: "adjacent" },
      ],
    },
    {
      name: "sensitivity",
      label: "Case Sensitivity",
      type: "select",
      defaultValue: "sensitive",
      options: [
        { title: "Case-sensitive", value: "sensitive" },
        { title: "Case-insensitive", value: "insensitive" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: removeDuplicates(ctx.input, {
      onlyAdjacent: ctx.params.mode === "adjacent",
      caseSensitive: ctx.params.sensitivity !== "insensitive",
    }),
  }),
};

export const keepDuplicateOrUniqueLinesCommand: CommandDefinition = {
  id: "textPowerTools.keepDuplicateOrUniqueLines",
  title: "Keep Duplicates or Unique Lines",
  category: "Remove",
  kind: "transform",
  keywords: ["duplicates", "unique", "uniq", "keep"],
  parameters: [
    {
      name: "what",
      label: "Keep",
      type: "select",
      defaultValue: "duplicates",
      requireInlineSelection: true,
      options: [
        { title: "Only duplicate lines", value: "duplicates" },
        { title: "Only adjacent duplicates", value: "duplicatesAdjacent" },
        { title: "Only unique lines (no duplicates)", value: "uniques" },
      ],
    },
    {
      name: "sensitivity",
      label: "Case Sensitivity",
      type: "select",
      defaultValue: "sensitive",
      options: [
        { title: "Case-sensitive", value: "sensitive" },
        { title: "Case-insensitive", value: "insensitive" },
      ],
    },
  ],
  execute: (ctx) => {
    const what = ctx.params.what || "duplicates";
    return {
      output: keepOnly(ctx.input, {
        what: what === "uniques" ? "uniques" : "duplicates",
        onlyAdjacent: what === "duplicatesAdjacent",
        caseSensitive: ctx.params.sensitivity !== "insensitive",
      }),
    };
  },
};

export const removeEmptyOrBlankLinesCommand: CommandDefinition = {
  id: "textPowerTools.removeEmptyOrBlankLines",
  title: "Remove Empty / Blank Lines",
  category: "Remove",
  kind: "transform",
  keywords: ["empty", "blank", "surplus", "lines"],
  parameters: [
    {
      name: "type",
      label: "Line Type",
      type: "select",
      defaultValue: "empty",
      options: [
        { title: "Empty lines", value: "empty" },
        { title: "Blank lines (incl. whitespace)", value: "blank" },
      ],
    },
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "all",
      options: [
        { title: "Remove all", value: "all" },
        { title: "Remove surplus only", value: "surplus" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: removeEmptyOrBlankLines(ctx.input, {
      type: ctx.params.type === "blank" ? "blank" : "empty",
      onlySurplus: ctx.params.mode === "surplus",
    }),
  }),
};

export const cleanWhitespaceCommand: CommandDefinition = {
  id: "textPowerTools.cleanWhitespace",
  title: "Clean Whitespace & Newlines",
  category: "Remove",
  kind: "transform",
  keywords: ["whitespace", "newlines", "collapse", "space"],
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
      ],
    },
  ],
  execute: (ctx) => {
    switch (ctx.params.mode) {
      case "removeWhitespace":
        return { output: joinLines(splitLinesPreserveEmpty(ctx.input).map((l) => l.replace(/\s/g, ""))) };
      case "removeNewLines":
        return { output: removeNewLines(ctx.input, false) };
      case "trimAndRemoveNewLines":
        return { output: removeNewLines(ctx.input, true) };
      case "collapseAll":
        return { output: replaceNewLinesAndWhitespaceWithSingleSpace(ctx.input) };
      default:
        return { output: replaceWhitespaceWithSingleSpace(ctx.input) };
    }
  },
};

export const keepRandomLinesCommand: CommandDefinition = {
  id: "textPowerTools.keepRandomLines",
  title: "Keep Random Lines",
  category: "Remove",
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
    { name: "amount", label: "Amount", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => {
    const unit = ctx.params.unit === "percentage" ? "percentage" : "integer";
    const fallback = unit === "percentage" ? 50 : 5;
    return { output: keepRandomLines(ctx.input, parseIntParam(ctx.params.amount, fallback, "Amount"), unit) };
  },
};

export const stripSpecialCharactersCommand: CommandDefinition = {
  id: "textPowerTools.stripSpecialCharacters",
  title: "Remove Control / ANSI Characters",
  category: "Remove",
  kind: "transform",
  keywords: ["ansi", "control", "color", "terminal", "strip", "sanitize"],
  parameters: [
    {
      name: "type",
      label: "Remove",
      type: "select",
      defaultValue: "both",
      options: [
        { title: "ANSI escape codes & control chars", value: "both" },
        { title: "ANSI escape codes only", value: "ansi" },
        { title: "Control characters only", value: "control" },
      ],
    },
  ],
  execute: (ctx) => {
    if (ctx.params.type === "ansi") {
      return { output: removeAnsiEscapeCodes(ctx.input) };
    }
    if (ctx.params.type === "control") {
      return { output: removeControlCharacters(ctx.input) };
    }
    return { output: removeControlCharacters(removeAnsiEscapeCodes(ctx.input)) };
  },
};

export const REMOVE_COMMANDS: CommandDefinition[] = [
  repeatTextCommand,
  removeDuplicatesCommand,
  keepDuplicateOrUniqueLinesCommand,
  removeEmptyOrBlankLinesCommand,
  cleanWhitespaceCommand,
  keepRandomLinesCommand,
  stripSpecialCharactersCommand,
];
