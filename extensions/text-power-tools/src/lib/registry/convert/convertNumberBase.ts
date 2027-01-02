import { parseIntParam } from "../../params";
import {
  NumberBase,
  NumberGroupDigits,
  NumberPrefixMode,
  SourceNumberBase,
  convertNumberBase,
} from "../../transforms/convert/numberBase";
import { CommandDefinition } from "../../types";
import { ARITHMETIC_OPTIONS, parseArithmetic } from "./shared";

const SOURCE_BASE_OPTIONS = [
  { title: "Auto-detect", value: "auto" },
  { title: "Decimal (10)", value: "dec" },
  { title: "Hexadecimal (16)", value: "hex" },
  { title: "Octal (8)", value: "oct" },
  { title: "Binary (2)", value: "bin" },
  { title: "Roman (I–MMMCMXCIX)", value: "roman" },
];

const TARGET_BASE_OPTIONS = [
  { title: "Decimal (10)", value: "dec" },
  { title: "Hexadecimal (16)", value: "hex" },
  { title: "Octal (8)", value: "oct" },
  { title: "Binary (2)", value: "bin" },
  { title: "Roman (I–MMMCMXCIX)", value: "roman" },
];

const PREFIX_OPTIONS = [
  { title: "None", value: "none" },
  { title: "Auto (0b / 0o / 0x)", value: "auto" },
];

const GROUP_DIGITS_OPTIONS = [
  { title: "None", value: "none" },
  { title: "Every 4 digits", value: "4" },
  { title: "Every 8 digits", value: "8" },
];

function parseSourceBase(raw: string | undefined): SourceNumberBase {
  if (raw === "dec" || raw === "hex" || raw === "oct" || raw === "bin" || raw === "roman") {
    return raw;
  }
  return "auto";
}

function parseTargetBase(raw: string | undefined): NumberBase {
  if (raw === "dec" || raw === "oct" || raw === "bin" || raw === "roman") {
    return raw;
  }
  return "hex";
}

function parsePrefixMode(raw: string | undefined): NumberPrefixMode {
  return raw === "auto" ? "auto" : "none";
}

function parseGroupDigits(raw: string | undefined): NumberGroupDigits {
  if (raw === "4" || raw === "8") {
    return raw;
  }
  return "none";
}

export const convertNumberBaseCommand: CommandDefinition = {
  id: "textPowerTools.convertNumberBase",
  cliName: "cmd-convert-number-base",
  title: "Convert Number Base",
  category: "Convert",
  kind: "transform",
  customView: "optionList",
  keywords: ["number", "base", "decimal", "hex", "hexadecimal", "octal", "binary", "roman", "convert"],
  parameters: [
    { name: "fromBase", label: "From Base", type: "select", defaultValue: "auto", options: SOURCE_BASE_OPTIONS },
    { name: "toBase", label: "To Base", type: "select", defaultValue: "hex", options: TARGET_BASE_OPTIONS },
    { name: "arithmetic", label: "Bit Width", type: "select", defaultValue: "arbitrary", options: ARITHMETIC_OPTIONS },
    {
      name: "prefix",
      label: "Prefix",
      type: "select",
      defaultValue: "none",
      inline: false,
      options: PREFIX_OPTIONS,
    },
    {
      name: "groupDigits",
      label: "Group Digits",
      type: "select",
      defaultValue: "none",
      inline: false,
      options: GROUP_DIGITS_OPTIONS,
    },
    {
      name: "minWidth",
      label: "Minimum Width (zero-pad)",
      type: "number",
      defaultValue: "0",
      placeholder: "0 (no padding)",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    const minWidth = parseIntParam(ctx.params.minWidth, 0, "Minimum Width");
    if (minWidth < 0) {
      throw new Error("Minimum Width must be a non-negative integer.");
    }
    return convertNumberBase(ctx.input, {
      fromBase: parseSourceBase(ctx.params.fromBase),
      toBase: parseTargetBase(ctx.params.toBase),
      arithmetic: parseArithmetic(ctx.params.arithmetic),
      prefix: parsePrefixMode(ctx.params.prefix),
      groupDigits: parseGroupDigits(ctx.params.groupDigits),
      minWidth,
      settings: ctx.settings,
    });
  },
};
