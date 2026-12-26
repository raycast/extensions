import { parseCount, parseStrictDecimalBigInt, parseStrictFiniteNumber, parseStrictHexBigInt } from "../params";
import {
  generateNumberSequence,
  generateRandomIntegerFromRange,
  generateRandomRealFromRange,
} from "../transforms/generateNumbers";
import { CommandDefinition } from "../types";

function parseStartIncrement(
  rawStart: string | undefined,
  rawInc: string | undefined,
  radix: 10 | 16,
): { start: bigint; inc: bigint } {
  const parse = radix === 16 ? parseStrictHexBigInt : parseStrictDecimalBigInt;
  const start = parse(rawStart, "1", "Starting number");
  const inc = parse(rawInc, "1", "Increment");
  if (inc === 0n) {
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
    output: generateRandomIntegerFromRange(
      "decimal",
      parseStrictDecimalBigInt(ctx.params.rangeStart, "1", "Range start"),
      parseStrictDecimalBigInt(ctx.params.rangeEnd, "100", "Range end"),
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
    output: generateRandomIntegerFromRange(
      "hexadecimal",
      parseStrictHexBigInt(ctx.params.rangeStart, "1", "Range start"),
      parseStrictHexBigInt(ctx.params.rangeEnd, "ff", "Range end"),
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
    output: generateRandomRealFromRange(
      parseStrictFiniteNumber(ctx.params.rangeStart, 0, "Range start"),
      parseStrictFiniteNumber(ctx.params.rangeEnd, 1, "Range end"),
      parseCount(ctx.params.count),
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
