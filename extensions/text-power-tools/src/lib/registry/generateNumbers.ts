import { CommandDefinition } from "../types";
import { generateNumberSequence, generateRandomNumbersFromRange } from "../transforms/generateNumbers";

function parseCount(raw: string | undefined, fallback = 5): number {
  const n = raw === undefined || raw === "" ? fallback : Number.parseInt(raw, 10);
  if (Number.isNaN(n) || n < 1) {
    throw new Error("Count must be a positive integer.");
  }
  return n;
}

function parseStartIncrement(rawStart: string | undefined, rawInc: string | undefined, radix: 10 | 16) {
  const start = Number.parseInt(rawStart || "1", radix);
  const inc = Number.parseInt(rawInc || "1", radix);
  if (Number.isNaN(start)) {
    throw new Error("Starting number is not valid.");
  }
  if (Number.isNaN(inc) || inc === 0) {
    throw new Error("Increment must be a non-zero number.");
  }
  return { start, inc };
}

export const generateRandomDecimalFromRangeCommand: CommandDefinition = {
  id: "textPowerTools.generateRandomDecimalFromRange",
  title: "Generate Random Decimal from Range",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["random", "number", "decimal", "range"],
  parameters: [
    { name: "rangeStart", label: "Range Start", type: "number", defaultValue: "1", required: false },
    { name: "rangeEnd", label: "Range End", type: "number", defaultValue: "100", required: false },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => ({
    output: generateRandomNumbersFromRange(
      "decimal",
      false,
      Number.parseInt(ctx.params.rangeStart || "1", 10),
      Number.parseInt(ctx.params.rangeEnd || "100", 10),
      parseCount(ctx.params.count),
      ctx.settings,
    ),
  }),
};

export const generateRandomHexFromRangeCommand: CommandDefinition = {
  id: "textPowerTools.generateRandomHexFromRange",
  title: "Generate Random Hex from Range",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["random", "number", "hex", "range"],
  parameters: [
    { name: "rangeStart", label: "Range Start (hex)", type: "text", defaultValue: "1", required: false },
    { name: "rangeEnd", label: "Range End (hex)", type: "text", defaultValue: "ff", required: false },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => ({
    output: generateRandomNumbersFromRange(
      "hexadecimal",
      false,
      Number.parseInt(ctx.params.rangeStart || "1", 16),
      Number.parseInt(ctx.params.rangeEnd || "ff", 16),
      parseCount(ctx.params.count),
      ctx.settings,
    ),
  }),
};

export const generateRandomRealFromRangeCommand: CommandDefinition = {
  id: "textPowerTools.generateRandomRealFromRange",
  title: "Generate Random Real from Range",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["random", "number", "float", "real", "range"],
  parameters: [
    { name: "rangeStart", label: "Range Start", type: "text", defaultValue: "0", required: false },
    { name: "rangeEnd", label: "Range End", type: "text", defaultValue: "1", required: false },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => ({
    output: generateRandomNumbersFromRange(
      "decimal",
      true,
      Number.parseFloat(ctx.params.rangeStart || "0"),
      Number.parseFloat(ctx.params.rangeEnd || "1"),
      parseCount(ctx.params.count),
      ctx.settings,
    ),
  }),
};

export const insertDecimalSequenceCommand: CommandDefinition = {
  id: "textPowerTools.insertDecimalSequence",
  title: "Insert Decimal Number Sequence",
  category: "InsertNumbers",
  kind: "generate",
  keywords: ["numbers", "sequence", "decimal", "counter"],
  parameters: [
    { name: "start", label: "Start", type: "number", defaultValue: "1", required: false },
    { name: "increment", label: "Increment", type: "number", defaultValue: "1", required: false },
    { name: "count", label: "Count", type: "number", defaultValue: "10", required: false },
  ],
  execute: (ctx) => {
    const { start, inc } = parseStartIncrement(ctx.params.start, ctx.params.increment, 10);
    return { output: generateNumberSequence("decimal", start, inc, parseCount(ctx.params.count, 10), ctx.settings) };
  },
};

export const insertHexSequenceCommand: CommandDefinition = {
  id: "textPowerTools.insertHexSequence",
  title: "Insert Hex Number Sequence",
  category: "InsertNumbers",
  kind: "generate",
  keywords: ["numbers", "sequence", "hex", "hexadecimal"],
  parameters: [
    { name: "start", label: "Start (hex)", type: "text", defaultValue: "1", required: false },
    { name: "increment", label: "Increment (hex)", type: "text", defaultValue: "1", required: false },
    { name: "count", label: "Count", type: "number", defaultValue: "16", required: false },
  ],
  execute: (ctx) => {
    const { start, inc } = parseStartIncrement(ctx.params.start, ctx.params.increment, 16);
    return {
      output: generateNumberSequence("hexadecimal", start, inc, parseCount(ctx.params.count, 16), ctx.settings),
    };
  },
};

export const insertRomanSequenceCommand: CommandDefinition = {
  id: "textPowerTools.insertRomanSequence",
  title: "Insert Roman Numeral Sequence",
  category: "InsertNumbers",
  kind: "generate",
  keywords: ["numbers", "sequence", "roman"],
  parameters: [
    { name: "start", label: "Start", type: "number", defaultValue: "1", required: false },
    { name: "increment", label: "Increment", type: "number", defaultValue: "1", required: false },
    { name: "count", label: "Count", type: "number", defaultValue: "10", required: false },
  ],
  execute: (ctx) => {
    const { start, inc } = parseStartIncrement(ctx.params.start, ctx.params.increment, 10);
    return { output: generateNumberSequence("roman", start, inc, parseCount(ctx.params.count, 10), ctx.settings) };
  },
};

export const GENERATE_NUMBER_COMMANDS: CommandDefinition[] = [
  generateRandomDecimalFromRangeCommand,
  generateRandomHexFromRangeCommand,
  generateRandomRealFromRangeCommand,
  insertDecimalSequenceCommand,
  insertHexSequenceCommand,
  insertRomanSequenceCommand,
];
