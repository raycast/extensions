import { parseIntParam } from "../../params";
import { DeduplicateMode, deduplicateLines } from "../../transforms/count/deduplicate";
import { CommandDefinition } from "../../types";

function parseKeyColumns(raw: string | undefined): number[] | undefined {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    return undefined;
  }
  const parts = trimmed.split(",");
  const cols: number[] = [];
  for (const part of parts) {
    const item = part.trim();
    if (!item || !/^\d+$/.test(item)) {
      throw new Error(`Invalid key column "${item}". Use comma-separated positive integers (e.g. 1,3).`);
    }
    const num = Number(item);
    if (!Number.isSafeInteger(num) || num < 1) {
      throw new Error(`Key column "${item}" must be a positive integer.`);
    }
    cols.push(num);
  }
  return cols;
}

export const deduplicateLinesCommand: CommandDefinition = {
  id: "textPowerTools.deduplicateLines",
  cliName: "cmd-deduplicate-lines",
  lineBased: true,
  title: "Deduplicate Lines",
  category: "Count",
  kind: "transform",
  customView: "optionList",
  keywords: ["uniq", "dedupe", "duplicate", "unique", "adjacent", "remove", "keep"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "removeAll",
      requireInlineSelection: true,
      options: [
        { title: "Remove all duplicates", value: "removeAll" },
        { title: "Remove adjacent duplicates", value: "removeAdjacent" },
        { title: "Keep only duplicate lines", value: "keepDuplicates" },
        { title: "Keep only adjacent duplicates", value: "keepDuplicatesAdjacent" },
        { title: "Keep only unique lines", value: "keepUniques" },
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
    { name: "keyColumn", label: "CSV Key Column (1-based)", type: "number", inline: false },
    {
      name: "keyColumns",
      label: "Key Columns (1-based, comma-separated)",
      type: "text",
      placeholder: "e.g. 1,3",
      inline: false,
    },
    {
      name: "delimiter",
      label: "Column Delimiter",
      type: "text",
      placeholder: "Leave empty for CSV (or e.g. \\t, |, ;)",
      inline: false,
    },
    {
      name: "retain",
      label: "When Removing Duplicates",
      type: "select",
      inline: false,
      defaultValue: "first",
      options: [
        { title: "Keep First", value: "first" },
        { title: "Keep Last", value: "last" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: deduplicateLines(ctx.input, {
      keyColumn: ctx.params.keyColumn ? parseIntParam(ctx.params.keyColumn, 1, "CSV key column") : undefined,
      keyColumns: parseKeyColumns(ctx.params.keyColumns),
      delimiter: ctx.params.delimiter || undefined,
      last: ctx.params.retain === "last",
      mode: (ctx.params.mode as DeduplicateMode) || "removeAll",
      sensitivity: ctx.params.sensitivity === "insensitive" ? "insensitive" : "sensitive",
    }),
  }),
};
