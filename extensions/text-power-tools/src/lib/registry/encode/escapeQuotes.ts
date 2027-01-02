import { QuoteType, escapeQuotes } from "../../transforms/encode/quotes";
import { CommandDefinition } from "../../types";

export const escapeQuotesCommand: CommandDefinition = {
  id: "textPowerTools.escapeQuotes",
  cliName: "cmd-escape-quotes",
  title: "Escape / Unescape Quotes",
  category: "EncodeDecode",
  kind: "transform",
  customView: "optionList",
  keywords: ["escape", "unescape", "quote", "quotes", "double", "single", "backtick", "backslash"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "escape",
      requireInlineSelection: true,
      options: [
        { title: "Escape", value: "escape" },
        { title: "Unescape", value: "unescape" },
      ],
    },
    {
      name: "quoteType",
      label: "Quote Type",
      type: "select",
      defaultValue: "all",
      options: [
        { title: "All quotes (\", ', `)", value: "all" },
        { title: 'Double quotes (")', value: "double" },
        { title: "Single quotes (')", value: "single" },
        { title: "Backticks (`)", value: "backtick" },
        { title: "SQL single quotes (' -> '')", value: "sql" },
      ],
    },
    {
      name: "preserveExistingEscapes",
      label: "Preserve Existing Escapes",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (default)", value: "no" },
        { title: "Yes (idempotent)", value: "yes" },
      ],
    },
  ],
  execute: (ctx) => {
    const direction = ctx.params.direction === "unescape" ? "unescape" : "escape";
    const quoteType: QuoteType =
      ctx.params.quoteType === "double" ||
      ctx.params.quoteType === "single" ||
      ctx.params.quoteType === "backtick" ||
      ctx.params.quoteType === "sql"
        ? ctx.params.quoteType
        : "all";
    return {
      output: escapeQuotes(ctx.input, direction, quoteType, ctx.params.preserveExistingEscapes === "yes"),
    };
  },
};
