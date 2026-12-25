import { CommandDefinition } from "../types";
import {
  affixLines,
  formatContentAsTable,
  joinEveryNLines,
  padLines,
  splitLinesByString,
  trimLines,
} from "../transforms/format";

function parseIntParam(raw: string | undefined, fallback: number, label: string): number {
  const val = raw === undefined || raw === "" ? fallback : Number.parseInt(raw, 10);
  if (Number.isNaN(val)) {
    throw new Error(`${label} must be a valid integer.`);
  }
  return val;
}

export const padLinesCommand: CommandDefinition = {
  id: "textPowerTools.padLines",
  title: "Pad Lines",
  category: "Pad",
  kind: "transform",
  keywords: ["pad", "left", "right", "align"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "start",
      requireInlineSelection: true,
      options: [
        { title: "Pad start (left)", value: "start" },
        { title: "Pad end (right)", value: "end" },
      ],
    },
    { name: "length", label: "Target Length", type: "number", required: true, placeholder: "10" },
    {
      name: "padString",
      label: "Pad String (optional)",
      type: "text",
      required: false,
      placeholder: "Default pad char",
    },
  ],
  execute: (ctx) => ({
    output: padLines(
      ctx.input,
      ctx.params.direction === "end" ? "end" : "start",
      parseIntParam(ctx.params.length, 0, "Pad length"),
      ctx.params.padString || ctx.settings.defaultPadString || " ",
    ),
  }),
};

export const affixLinesCommand: CommandDefinition = {
  id: "textPowerTools.affixLines",
  title: "Affix / Wrap Lines",
  category: "Pad",
  kind: "transform",
  keywords: ["prefix", "suffix", "prepend", "append", "wrap", "quote", "affix"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "prefix",
      requireInlineSelection: true,
      options: [
        { title: "Prefix only", value: "prefix" },
        { title: "Suffix only", value: "suffix" },
        { title: "Wrap (same text)", value: "both" },
        { title: "Wrap (prefix & suffix)", value: "wrap" },
      ],
    },
    { name: "prefix", label: "Text / Prefix", type: "text", required: true, placeholder: "Prefix or wrapper" },
    { name: "suffix", label: "Suffix (for Wrap mode)", type: "text", required: false, placeholder: "Closing text" },
  ],
  execute: (ctx) => {
    const mode = ctx.params.mode || "prefix";
    const text = ctx.params.prefix ?? "";
    const suffix = ctx.params.suffix ?? "";
    if (mode === "suffix") {
      return { output: affixLines(ctx.input, "", text) };
    }
    if (mode === "both") {
      return { output: affixLines(ctx.input, text, text) };
    }
    if (mode === "wrap") {
      return { output: affixLines(ctx.input, text, suffix) };
    }
    return { output: affixLines(ctx.input, text, "") };
  },
};

export const trimLinesCommand: CommandDefinition = {
  id: "textPowerTools.trimLines",
  title: "Trim Lines",
  category: "Trim",
  kind: "transform",
  keywords: ["trim", "leading", "trailing", "whitespace", "strip"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "both",
      options: [
        { title: "Start and end", value: "both" },
        { title: "Start only", value: "start" },
        { title: "End only", value: "end" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: trimLines(ctx.input, (ctx.params.direction as "start" | "end" | "both") || "both"),
  }),
};

export const formatContentAsTableCommand: CommandDefinition = {
  id: "textPowerTools.formatContentAsTable",
  title: "Format as Table",
  category: "FormatContentAsTable",
  kind: "transform",
  keywords: ["table", "align", "csv", "tsv", "pipe", "semicolon", "markdown"],
  parameters: [
    {
      name: "delimiter",
      label: "Delimiter (or \\t for tab)",
      type: "text",
      defaultValue: "|",
      placeholder: "| , ; or \\t",
      required: false,
    },
    {
      name: "padding",
      label: "Padding",
      type: "select",
      defaultValue: "padded",
      options: [
        { title: "Pad around delimiter", value: "padded" },
        { title: "Compact", value: "compact" },
      ],
    },
  ],
  execute: (ctx) => {
    const raw = ctx.params.delimiter ?? "|";
    const delimiter = raw === "\\t" ? "\t" : raw;
    return { output: formatContentAsTable(ctx.input, delimiter, ctx.params.padding !== "compact") };
  },
};

export const joinLinesCommand: CommandDefinition = {
  id: "textPowerTools.joinLines",
  title: "Join Every N Lines",
  category: "Join",
  kind: "transform",
  keywords: ["join", "merge", "combine", "lines", "single"],
  parameters: [
    {
      name: "lineCount",
      label: "Lines per Group (blank or <2 = all)",
      type: "number",
      defaultValue: "",
      required: false,
    },
    {
      name: "joinString",
      label: "Separator",
      type: "text",
      defaultValue: "",
      placeholder: "Space, comma, pipe...",
      required: false,
    },
  ],
  execute: (ctx) => {
    const raw = ctx.params.lineCount?.trim() ?? "";
    const lineCount = raw === "" ? null : parseIntParam(raw, 0, "Line count");
    return {
      output: joinEveryNLines(ctx.input, lineCount, ctx.params.joinString ?? ""),
    };
  },
};

export const splitLinesCommand: CommandDefinition = {
  id: "textPowerTools.splitLines",
  title: "Split Lines by String",
  category: "Join",
  kind: "transform",
  keywords: ["split", "explode", "delimiter", "comma", "space", "pipe"],
  parameters: [
    {
      name: "splitString",
      label: "Split String",
      type: "text",
      defaultValue: ",",
      placeholder: ", ; | or space",
      required: false,
    },
  ],
  execute: (ctx) => ({ output: splitLinesByString(ctx.input, ctx.params.splitString || ",") }),
};

export const FORMAT_COMMANDS: CommandDefinition[] = [
  padLinesCommand,
  affixLinesCommand,
  trimLinesCommand,
  formatContentAsTableCommand,
  joinLinesCommand,
  splitLinesCommand,
];
