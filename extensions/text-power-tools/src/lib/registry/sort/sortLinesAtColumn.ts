import { sortCsv } from "../../transforms/csv";
import { normalizeLocale } from "../../text";
import { parseIntParam } from "../../params";
import { parseSortKeysSpec, sortByColumns, sortLinesAtColumn } from "../../transforms/sort/basic";
import { CommandDefinition } from "../../types";

export const sortLinesAtColumnCommand: CommandDefinition = {
  id: "textPowerTools.sortLinesAtColumn",
  cliName: "cmd-sort-lines-at-column",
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
    {
      name: "csvColumn",
      label: "CSV Column (Header or Number)",
      type: "text",
      placeholder: "Leave empty for character position",
      inline: false,
    },
    {
      name: "sortKeys",
      label: "Multi-Level Sort Keys",
      type: "text",
      placeholder: "e.g. 1:text:asc, 3:number:desc",
      inline: false,
    },
    {
      name: "delimiter",
      label: "Column Delimiter (for Sort Keys)",
      type: "text",
      placeholder: "Leave empty for CSV (or e.g. \\t, |, ;)",
      inline: false,
    },
  ],
  execute: (ctx) => {
    if (ctx.params.sortKeys?.trim()) {
      const keys = parseSortKeysSpec(ctx.params.sortKeys);
      return {
        output: sortByColumns(ctx.input, keys, {
          caseSensitive: ctx.params.sensitivity !== "insensitive",
          locale: ctx.settings.customLocale || undefined,
          delimiter: ctx.params.delimiter || undefined,
        }),
      };
    }
    if (ctx.params.csvColumn)
      return {
        output: sortCsv(
          ctx.input,
          ctx.params.csvColumn,
          ctx.params.direction !== "descending",
          ctx.params.sensitivity !== "insensitive",
          normalizeLocale(ctx.settings.customLocale),
        ),
      };
    const column = parseIntParam(ctx.params.column, 1, "Column");
    if (column < 1) {
      throw new Error("Column must be a positive integer.");
    }
    return {
      output: sortLinesAtColumn(
        ctx.input,
        ctx.params.sensitivity !== "insensitive",
        ctx.params.direction === "descending" ? "descending" : "ascending",
        column,
        ctx.settings.customLocale || undefined,
      ),
    };
  },
};
