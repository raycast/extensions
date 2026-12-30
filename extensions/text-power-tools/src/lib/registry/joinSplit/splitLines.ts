import { ChunkUnit, SplitLinesMode, splitLinesResult } from "../../transforms/joinSplit/split";
import { CommandDefinition } from "../../types";

export const splitLinesCommand: CommandDefinition = {
  id: "textPowerTools.splitLines",
  cliName: "cmd-split-lines",
  title: "Split Lines",
  category: "JoinSplit",
  kind: "transform",
  keywords: ["split", "explode", "delimiter", "wrap", "max", "length", "group", "blank", "regex", "chunks"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "bySeparator",
      requireInlineSelection: true,
      options: [
        { title: "By separator", value: "bySeparator" },
        { title: "By regex pattern", value: "byRegex" },
        { title: "Bounded numbered chunks", value: "boundedChunks" },
        { title: "Every N lines (insert blank line)", value: "everyNthLine" },
        { title: "Wrap at max length (word boundary)", value: "atMaxLengthWord" },
        { title: "Wrap at max length (hard wrap)", value: "atMaxLengthHard" },
      ],
    },
    {
      name: "value",
      label: "Separator, Regex, or Positive Integer",
      type: "text",
      defaultValue: ",",
      placeholder: ", ; | regex or max length / N",
      required: false,
    },
    {
      name: "respectQuotes",
      label: "Respect Quotes",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (plain split)", value: "no" },
        { title: "Yes (ignore separator inside quotes)", value: "yes" },
      ],
    },
    {
      name: "keepDelimiter",
      label: "Keep Regex Delimiter",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (discard delimiter)", value: "no" },
        { title: "Yes (keep delimiter as line)", value: "yes" },
      ],
    },
    {
      name: "chunkUnit",
      label: "Chunk Size Unit",
      type: "select",
      defaultValue: "chars",
      inline: false,
      options: [
        { title: "Characters (graphemes)", value: "chars" },
        { title: "UTF-8 bytes", value: "bytes" },
      ],
    },
  ],
  execute: (ctx) => {
    const chunkUnit: ChunkUnit = ctx.params.chunkUnit === "bytes" ? "bytes" : "chars";
    return splitLinesResult(ctx.input, (ctx.params.mode || "bySeparator") as SplitLinesMode, ctx.params.value ?? ",", {
      respectQuotes: ctx.params.respectQuotes === "yes",
      keepDelimiter: ctx.params.keepDelimiter === "yes",
      chunkUnit,
    });
  },
};
