import { AstralFormat, transformUnicodeEscapes } from "../../transforms/encode/unicode";
import { CommandDefinition } from "../../types";
import { DIRECTION_OPTIONS, SCOPE_OPTIONS_LINE_DEFAULT } from "./shared";

export const unicodeEscapesCommand: CommandDefinition = {
  id: "textPowerTools.unicodeEscapes",
  cliName: "cmd-unicode-escapes",
  title: "Unicode Escapes Encode / Decode",
  category: "EncodeDecode",
  kind: "transform",
  customView: "optionList",
  keywords: ["unicode", "escape", "encode", "decode"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "encode",
      requireInlineSelection: true,
      options: DIRECTION_OPTIONS,
    },
    { name: "scope", label: "Scope", type: "select", defaultValue: "eachLine", options: SCOPE_OPTIONS_LINE_DEFAULT },
    {
      name: "astralFormat",
      label: "Astral Format",
      type: "select",
      defaultValue: "surrogate",
      inline: false,
      options: [
        { title: "UTF-16 surrogate pair (\\uD83D\\uDE00)", value: "surrogate" },
        { title: "Code point (\\u{1F600})", value: "codePoint" },
      ],
    },
  ],
  execute: (ctx) => {
    const astralFormat: AstralFormat = ctx.params.astralFormat === "codePoint" ? "codePoint" : "surrogate";
    return {
      output: transformUnicodeEscapes(
        ctx.input,
        ctx.params.direction === "decode" ? "decode" : "encode",
        ctx.params.scope !== "whole",
        astralFormat,
      ),
    };
  },
};
