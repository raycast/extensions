import { parseIntParam } from "../../params";
import { CountStatsMode, countStats } from "../../transforms/count/stats";
import { CommandDefinition } from "../../types";

export const countStatsCommand: CommandDefinition = {
  id: "textPowerTools.countStats",
  cliName: "cmd-count-stats",
  lineBased: false,
  title: "Count & Stats",
  category: "Count",
  kind: "transform",
  customView: "optionList",
  keywords: [
    "count",
    "stats",
    "statistics",
    "words",
    "lines",
    "characters",
    "graphemes",
    "bytes",
    "frequency",
    "occurrences",
    "duplicates",
    "gap",
    "missing",
    "sequence",
    "reading",
  ],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "summary",
      requireInlineSelection: true,
      options: [
        { title: "Summary (lines, words, chars, bytes)", value: "summary" },
        { title: "Shortest & Longest Lines", value: "lineLengths" },
        { title: "Word count", value: "words" },
        { title: "Unique words (count + list)", value: "uniqueWords" },
        { title: "Line occurrences (all)", value: "lineOccurrences" },
        { title: "Line occurrences (adjacent)", value: "lineOccurrencesAdjacent" },
        { title: "Duplicate line counts", value: "duplicateLineCount" },
        { title: "Word frequency", value: "wordFrequency" },
        { title: "Character frequency", value: "charFrequency" },
        { title: "Sequence gaps & duplicates", value: "sequenceGaps" },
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
    {
      name: "readingWpm",
      label: "Reading Speed (WPM)",
      type: "number",
      defaultValue: "200",
      placeholder: "200",
      inline: false,
    },
  ],
  execute: (ctx) => {
    const readingWpm = parseIntParam(ctx.params.readingWpm, 200, "Reading speed (WPM)");
    if (readingWpm < 1) {
      throw new Error("Reading speed (WPM) must be a positive integer.");
    }
    return countStats(ctx.input, {
      mode: (ctx.params.mode as CountStatsMode) || "summary",
      sensitivity: ctx.params.sensitivity === "insensitive" ? "insensitive" : "sensitive",
      readingWpm,
    });
  },
};
