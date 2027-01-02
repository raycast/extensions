import { JsonEscapeMode, transformJsonEscape } from "../../transforms/encode/jsonEscape";
import { CommandDefinition } from "../../types";

export const jsonEscapeCommand: CommandDefinition = {
  id: "textPowerTools.jsonEscape",
  cliName: "cmd-json-escape",
  lineBased: false,
  title: "JSON Escape / Unescape / Lines to Strings",
  category: "EncodeDecode",
  kind: "transform",
  customView: "optionList",
  keywords: ["json", "escape", "unescape", "string", "literal", "quote"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "escape",
      requireInlineSelection: true,
      options: [
        { title: "Escape", value: "escape" },
        { title: "Unescape", value: "unescape" },
        { title: "Lines to JSON strings", value: "linesToJsonStrings" },
        { title: "JSON strings to lines", value: "jsonStringsToLines" },
      ],
    },
  ],
  execute: (ctx) => {
    const mode: JsonEscapeMode =
      ctx.params.mode === "unescape" ||
      ctx.params.mode === "linesToJsonStrings" ||
      ctx.params.mode === "jsonStringsToLines"
        ? ctx.params.mode
        : "escape";
    return {
      output: transformJsonEscape(ctx.input, mode),
    };
  },
};
