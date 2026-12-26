import { CommandDefinition, joinLines, splitLinesPreserveEmpty } from "../types";
import { EncodingType, modifyEncoding } from "../transforms/encode";

const DIRECTION_OPTIONS = [
  { title: "Encode", value: "encode" },
  { title: "Decode", value: "decode" },
];

const SCOPE_OPTIONS_WHOLE_DEFAULT = [
  { title: "Whole text", value: "whole" },
  { title: "Each line", value: "eachLine" },
];

const SCOPE_OPTIONS_LINE_DEFAULT = [
  { title: "Each line", value: "eachLine" },
  { title: "Whole text", value: "whole" },
];

export const urlEncodeDecodeCommand: CommandDefinition = {
  id: "textPowerTools.urlEncodeDecode",
  title: "URL Encode / Decode",
  category: "Encoder",
  kind: "transform",
  keywords: ["url", "uri", "percent", "encode", "decode"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "encode",
      requireInlineSelection: true,
      options: DIRECTION_OPTIONS,
    },
    { name: "scope", label: "Scope", type: "select", defaultValue: "whole", options: SCOPE_OPTIONS_WHOLE_DEFAULT },
  ],
  execute: (ctx) => ({
    output: modifyEncoding(
      ctx.input,
      "url",
      ctx.params.direction === "decode" ? "decode" : "encode",
      ctx.params.scope === "eachLine",
    ),
  }),
};

export const htmlEntitiesCommand: CommandDefinition = {
  id: "textPowerTools.htmlEntities",
  title: "HTML Entities Encode / Decode",
  category: "Encoder",
  kind: "transform",
  keywords: ["html", "entities", "encode", "decode"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "encode",
      requireInlineSelection: true,
      options: DIRECTION_OPTIONS,
    },
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "html",
      options: [
        { title: "Standard special chars", value: "html" },
        { title: "Including non-ASCII", value: "htmlNonAscii" },
        { title: "All named references", value: "htmlAllNamed" },
      ],
    },
    { name: "scope", label: "Scope", type: "select", defaultValue: "whole", options: SCOPE_OPTIONS_WHOLE_DEFAULT },
  ],
  execute: (ctx) => ({
    output: modifyEncoding(
      ctx.input,
      (ctx.params.mode as EncodingType) || "html",
      ctx.params.direction === "decode" ? "decode" : "encode",
      ctx.params.scope === "eachLine",
    ),
  }),
};

export const xmlEntitiesCommand: CommandDefinition = {
  id: "textPowerTools.xmlEntities",
  title: "XML Entities Encode / Decode",
  category: "Encoder",
  kind: "transform",
  keywords: ["xml", "entities", "encode", "decode"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "encode",
      requireInlineSelection: true,
      options: DIRECTION_OPTIONS,
    },
    { name: "scope", label: "Scope", type: "select", defaultValue: "whole", options: SCOPE_OPTIONS_WHOLE_DEFAULT },
  ],
  execute: (ctx) => ({
    output: modifyEncoding(
      ctx.input,
      "xml",
      ctx.params.direction === "decode" ? "decode" : "encode",
      ctx.params.scope === "eachLine",
    ),
  }),
};

export const jsonEscapeCommand: CommandDefinition = {
  id: "textPowerTools.jsonEscape",
  title: "JSON Escape / Unescape",
  category: "Encoder",
  kind: "transform",
  keywords: ["json", "escape", "unescape", "string"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "encode",
      requireInlineSelection: true,
      options: DIRECTION_OPTIONS,
    },
  ],
  execute: (ctx) => ({
    output: modifyEncoding(ctx.input, "json", ctx.params.direction === "decode" ? "decode" : "encode", false),
  }),
};

export const convertToJsonStringCommand: CommandDefinition = {
  id: "textPowerTools.convertToJsonString",
  lineBased: true,
  title: "Convert Lines to JSON Strings",
  category: "Encoder",
  kind: "transform",
  keywords: ["json", "string", "literal", "quote"],
  execute: (ctx) => ({
    output: joinLines(splitLinesPreserveEmpty(ctx.input).map((line) => JSON.stringify(line))),
  }),
};

export const unicodeEscapesCommand: CommandDefinition = {
  id: "textPowerTools.unicodeEscapes",
  title: "Unicode Escapes Encode / Decode",
  category: "Encoder",
  kind: "transform",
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
  ],
  execute: (ctx) => ({
    output: modifyEncoding(
      ctx.input,
      "unicodeEscape",
      ctx.params.direction === "decode" ? "decode" : "encode",
      ctx.params.scope !== "whole",
    ),
  }),
};

export const base64Command: CommandDefinition = {
  id: "textPowerTools.base64",
  title: "Base64 Encode / Decode",
  category: "Encoder",
  kind: "transform",
  keywords: ["base64", "b64", "encode", "decode"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "encode",
      requireInlineSelection: true,
      options: DIRECTION_OPTIONS,
    },
    { name: "scope", label: "Scope", type: "select", defaultValue: "whole", options: SCOPE_OPTIONS_WHOLE_DEFAULT },
  ],
  execute: (ctx) => ({
    output: modifyEncoding(
      ctx.input,
      "base64",
      ctx.params.direction === "decode" ? "decode" : "encode",
      ctx.params.scope === "eachLine",
    ),
  }),
};

export const ENCODE_COMMANDS: CommandDefinition[] = [
  urlEncodeDecodeCommand,
  htmlEntitiesCommand,
  xmlEntitiesCommand,
  jsonEscapeCommand,
  convertToJsonStringCommand,
  unicodeEscapesCommand,
  base64Command,
];
