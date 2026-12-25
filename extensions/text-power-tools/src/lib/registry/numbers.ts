import { CommandDefinition } from "../types";
import { NumberArithmetic, commaizeNumbers, convertNumbers } from "../transforms/numbers";

const ARITHMETIC_OPTIONS = [
  { title: "Arbitrary precision", value: "arbitrary" },
  { title: "8-bit", value: "8" },
  { title: "16-bit", value: "16" },
  { title: "32-bit", value: "32" },
  { title: "64-bit", value: "64" },
];

function parseArithmetic(raw: string | undefined): NumberArithmetic | undefined {
  if (raw === "8" || raw === "16" || raw === "32" || raw === "64") {
    return Number(raw) as NumberArithmetic;
  }
  return undefined;
}

function parseBigIntParam(raw: string | undefined): bigint {
  const valStr = raw === undefined || raw.trim() === "" ? "1" : raw.trim();
  let val: bigint;
  try {
    val = BigInt(valStr);
  } catch {
    throw new Error("Increment must be a valid integer.");
  }
  if (val === 0n) {
    throw new Error("Increment cannot be 0.");
  }
  return val;
}

export const convertHexToDecimalCommand: CommandDefinition = {
  id: "textPowerTools.convertHexToDecimal",
  title: "Convert Hex to Decimal",
  category: "Converter",
  kind: "transform",
  keywords: ["hex", "hexadecimal", "decimal", "convert"],
  parameters: [
    { name: "arithmetic", label: "Bit Width", type: "select", defaultValue: "arbitrary", options: ARITHMETIC_OPTIONS },
  ],
  execute: (ctx) =>
    convertNumbers(ctx.input, {
      source: "hexadecimal",
      target: "decimal",
      arithmetic: parseArithmetic(ctx.params.arithmetic),
      settings: ctx.settings,
    }),
};

export const convertDecimalToHexCommand: CommandDefinition = {
  id: "textPowerTools.convertDecimalToHex",
  title: "Convert Decimal to Hex",
  category: "Converter",
  kind: "transform",
  keywords: ["decimal", "hex", "hexadecimal", "convert"],
  parameters: [
    { name: "arithmetic", label: "Bit Width", type: "select", defaultValue: "arbitrary", options: ARITHMETIC_OPTIONS },
  ],
  execute: (ctx) =>
    convertNumbers(ctx.input, {
      source: "decimal",
      target: "hexadecimal",
      arithmetic: parseArithmetic(ctx.params.arithmetic),
      settings: ctx.settings,
    }),
};

export const commaizeNumbersCommand: CommandDefinition = {
  id: "textPowerTools.commaizeNumbers",
  title: "Commaize / Format Numbers",
  category: "Converter",
  kind: "transform",
  keywords: ["comma", "commaize", "thousands", "separator", "format", "number", "numeric"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "add",
      options: [
        { title: "Add separators", value: "add" },
        { title: "Remove separators", value: "remove" },
      ],
    },
    {
      name: "separator",
      label: "Separator",
      type: "select",
      defaultValue: ",",
      options: [
        { title: "Comma (,)", value: "," },
        { title: "Underscore (_)", value: "_" },
        { title: "Space ( )", value: " " },
      ],
    },
  ],
  execute: (ctx) => ({
    output: commaizeNumbers(
      ctx.input,
      ctx.params.mode === "remove" ? "remove" : "add",
      ctx.params.separator === "_" || ctx.params.separator === " " ? ctx.params.separator : ",",
    ),
  }),
};

export const changeDecimalNumbersCommand: CommandDefinition = {
  id: "textPowerTools.changeDecimalNumbers",
  title: "Change Decimal Numbers",
  category: "IncreaseDecrease",
  kind: "transform",
  keywords: ["increase", "decrease", "increment", "decrement", "decimal", "math"],
  parameters: [
    { name: "increment", label: "Increment (e.g. 1, -1, 10)", type: "text", defaultValue: "1", required: false },
  ],
  execute: (ctx) =>
    convertNumbers(ctx.input, {
      source: "decimal",
      target: "decimal",
      increment: parseBigIntParam(ctx.params.increment),
      settings: ctx.settings,
    }),
};

export const changeHexNumbersCommand: CommandDefinition = {
  id: "textPowerTools.changeHexNumbers",
  title: "Change Hex Numbers",
  category: "IncreaseDecrease",
  kind: "transform",
  keywords: ["increase", "decrease", "increment", "decrement", "hex", "math"],
  parameters: [
    { name: "increment", label: "Increment (decimal, e.g. 1, -1)", type: "text", defaultValue: "1", required: false },
    { name: "arithmetic", label: "Bit Width", type: "select", defaultValue: "arbitrary", options: ARITHMETIC_OPTIONS },
  ],
  execute: (ctx) =>
    convertNumbers(ctx.input, {
      source: "hexadecimal",
      target: "hexadecimal",
      arithmetic: parseArithmetic(ctx.params.arithmetic),
      increment: parseBigIntParam(ctx.params.increment),
      settings: ctx.settings,
    }),
};

export const NUMBER_COMMANDS: CommandDefinition[] = [
  convertHexToDecimalCommand,
  convertDecimalToHexCommand,
  commaizeNumbersCommand,
  changeDecimalNumbersCommand,
  changeHexNumbersCommand,
];
