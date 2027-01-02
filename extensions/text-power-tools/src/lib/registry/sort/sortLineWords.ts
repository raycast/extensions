import { WordSortMethod, sortLineWords } from "../../transforms/sort/basic";
import { CommandDefinition } from "../../types";

export const sortLineWordsCommand: CommandDefinition = {
  id: "textPowerTools.sortLineWords",
  cliName: "cmd-sort-line-words",
  title: "Sort Words in Lines",
  category: "Sort",
  kind: "transform",
  keywords: ["sort", "words", "tokens", "inline", "separator", "natural", "length", "last", "shuffle", "random"],
  parameters: [
    {
      name: "method",
      label: "Sort Method",
      type: "select",
      defaultValue: "alphabetical",
      options: [
        { title: "Alphabetical", value: "alphabetical" },
        { title: "Alphabetical (case-insensitive)", value: "alphabeticalInsensitive" },
        { title: "Natural (numeric-aware)", value: "natural" },
        { title: "Length", value: "length" },
        { title: "Last Character", value: "lastChar" },
        { title: "Shuffle (Random)", value: "shuffle" },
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
      name: "separator",
      label: "Separator",
      type: "text",
      placeholder: "Whitespace (default)",
      required: false,
    },
    {
      name: "punctuation",
      label: "Outer Punctuation",
      type: "select",
      inline: false,
      defaultValue: "sort",
      options: [
        { title: "Sort with Words", value: "sort" },
        { title: "Keep in Place", value: "keep" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: sortLineWords(
      ctx.input,
      (ctx.params.method as WordSortMethod) || "alphabetical",
      ctx.params.direction === "descending" ? "descending" : "ascending",
      ctx.params.separator || undefined,
      ctx.settings.customLocale || undefined,
      ctx.params.punctuation === "keep",
    ),
  }),
};
