import { parseIntParam } from "../params";
import { CommandDefinition } from "../types";
import { SortMethod, sortLines } from "../transforms/sort";

export const sortLinesCommand: CommandDefinition = {
  id: "textPowerTools.sortLines",
  title: "Sort Lines",
  category: "Sort",
  kind: "transform",
  keywords: ["sort", "semver", "ip", "cidr", "decimal", "hex", "length", "word", "grapheme"],
  parameters: [
    {
      name: "method",
      label: "Sort Method",
      type: "select",
      defaultValue: "caseSensitive",
      requireInlineSelection: true,
      options: [
        { title: "Case-sensitive", value: "caseSensitive" },
        { title: "Length (case-sensitive)", value: "lengthCaseSensitive" },
        { title: "Length (case-insensitive)", value: "lengthCaseInsensitive" },
        { title: "Word count", value: "wordCount" },
        { title: "Grapheme count", value: "graphemeCount" },
        { title: "Last word", value: "lastWord" },
        { title: "Semver", value: "semver" },
        { title: "IP address / CIDR", value: "ipAddress" },
        { title: "Decimal value", value: "decimal" },
        { title: "Hexadecimal value", value: "hexadecimal" },
      ],
    },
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
  ],
  execute: (ctx) => ({
    output: sortLines(
      ctx.input,
      (ctx.params.method as SortMethod) || "caseSensitive",
      ctx.params.direction === "descending" ? "descending" : "ascending",
      1,
      ctx.settings.customLocale || undefined,
    ),
  }),
};

export const sortLinesAtColumnCommand: CommandDefinition = {
  id: "textPowerTools.sortLinesAtColumn",
  title: "Sort Lines at Column",
  category: "Sort",
  kind: "transform",
  keywords: ["sort", "column"],
  parameters: [
    { name: "column", label: "Column (1-based)", type: "number", defaultValue: "1", required: false },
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
  ],
  execute: (ctx) => {
    const column = parseIntParam(ctx.params.column, 1, "Column");
    if (column < 1) {
      throw new Error("Column must be a positive integer.");
    }
    return {
      output: sortLines(
        ctx.input,
        ctx.params.sensitivity === "insensitive" ? "caseInsensitiveAtColumn" : "caseSensitiveAtColumn",
        ctx.params.direction === "descending" ? "descending" : "ascending",
        column,
        ctx.settings.customLocale || undefined,
      ),
    };
  },
};

export const shuffleLinesCommand: CommandDefinition = {
  id: "textPowerTools.shuffleLines",
  title: "Shuffle Lines",
  category: "Sort",
  kind: "transform",
  keywords: ["random", "randomize", "shuffle"],
  execute: (ctx) => ({ output: sortLines(ctx.input, "shuffle", "ascending") }),
};

export const reverseLinesCommand: CommandDefinition = {
  id: "textPowerTools.reverseLines",
  title: "Reverse Lines",
  category: "Sort",
  kind: "transform",
  keywords: ["reverse", "invert", "order"],
  execute: (ctx) => ({ output: sortLines(ctx.input, "reverse", "ascending") }),
};

export const SORT_COMMANDS: CommandDefinition[] = [
  sortLinesCommand,
  sortLinesAtColumnCommand,
  shuffleLinesCommand,
  reverseLinesCommand,
];
