import {
  parseCount,
  parseIntParam,
  parseStrictDecimalBigInt,
  parseStrictFiniteNumber,
  parseStrictHexBigInt,
} from "../../params";
import { generateNumberSequence } from "../../transforms/generate/numberSequence";
import { NumeralSystem } from "../../transforms/numbers";
import { CommandDefinition } from "../../types";

export const insertNumberSequenceCommand: CommandDefinition = {
  id: "textPowerTools.insertNumberSequence",
  cliName: "cmd-insert-number-sequence",
  title: "Insert Number Sequence",
  category: "Generate",
  kind: "generate",
  keywords: ["numbers", "sequence", "decimal", "hex", "hexadecimal", "roman", "counter", "pad"],
  parameters: [
    {
      name: "base",
      label: "Base",
      type: "select",
      defaultValue: "decimal",
      requireInlineSelection: true,
      options: [
        { title: "Decimal", value: "decimal" },
        { title: "Hexadecimal", value: "hex" },
        { title: "Roman numerals", value: "roman" },
      ],
    },
    { name: "start", label: "Start", type: "number", defaultValue: "1", required: false },
    { name: "count", label: "Count", type: "number", defaultValue: "10", required: false },
    { name: "step", label: "Step", type: "number", defaultValue: "1", required: false, inline: false },
    {
      name: "padWidth",
      label: "Pad Width (0 = none)",
      type: "number",
      defaultValue: "0",
      required: false,
      inline: false,
    },
    {
      name: "endValue",
      label: "End Value (optional)",
      type: "float",
      defaultValue: "",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    const base = ctx.params.base || "decimal";
    const numeralSystem: NumeralSystem = base === "hex" ? "hexadecimal" : base === "roman" ? "roman" : "decimal";
    const parse = numeralSystem === "hexadecimal" ? parseStrictHexBigInt : parseStrictDecimalBigInt;
    const start = parse(ctx.params.start, "1", "Start");
    const step = parse(ctx.params.step, "1", "Step");
    if (step === 0n) {
      throw new Error("Increment must be a non-zero number.");
    }
    const padWidth = parseIntParam(ctx.params.padWidth, 0, "Pad Width");
    const rawEnd = ctx.params.endValue?.trim() ?? "";
    let endValue: bigint | undefined;
    if (rawEnd !== "") {
      if (numeralSystem === "hexadecimal") {
        endValue = parseStrictHexBigInt(rawEnd, "1", "End Value");
      } else if (/^-?\d+$/.test(rawEnd)) {
        endValue = parseStrictDecimalBigInt(rawEnd, "1", "End Value");
      } else {
        const endNum = parseStrictFiniteNumber(rawEnd, 0, "End Value");
        endValue = step > 0n ? BigInt(Math.floor(endNum)) : BigInt(Math.ceil(endNum));
      }
    }
    return {
      output: generateNumberSequence(
        numeralSystem,
        start,
        step,
        endValue !== undefined ? 1 : parseCount(ctx.params.count, 10),
        ctx.settings,
        padWidth,
        { endValue },
      ),
    };
  },
};
