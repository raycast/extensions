import { JoinLinesMode, joinLinesTransform } from "../../transforms/joinSplit/join";
import { CommandDefinition } from "../../types";

export const joinLinesCommand: CommandDefinition = {
  id: "textPowerTools.joinLines",
  cliName: "cmd-join-lines",
  title: "Join Lines",
  category: "JoinSplit",
  kind: "transform",
  keywords: ["join", "merge", "combine", "lines", "reflow", "group", "single"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "withSeparator",
      requireInlineSelection: true,
      options: [
        { title: "All lines with separator", value: "withSeparator" },
        { title: "Every N lines", value: "everyNthLine" },
        { title: "Until minimum length", value: "forMinLength" },
        { title: "Within paragraphs (preserve blank lines)", value: "withinParagraphs" },
      ],
    },
    {
      name: "separator",
      label: "Separator",
      type: "text",
      defaultValue: " ",
      placeholder: "Space, comma, pipe...",
      required: false,
    },
    {
      name: "countOrLength",
      label: "N Lines / Min Length",
      type: "number",
      defaultValue: "",
      placeholder: "e.g. 2 or 80",
      required: false,
    },
  ],
  execute: (ctx) => ({
    output: joinLinesTransform(
      ctx.input,
      (ctx.params.mode || "withSeparator") as JoinLinesMode,
      ctx.params.separator ?? " ",
      ctx.params.countOrLength,
    ),
  }),
};
