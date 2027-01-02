import { parseStrictDecimalBigInt } from "../../params";
import { AdjustBase, adjustNumbers } from "../../transforms/convert/adjustNumbers";
import { calculateArithmetic } from "../../transforms/convert/arithmetic";
import { CommandDefinition } from "../../types";
import { ARITHMETIC_OPTIONS, parseArithmetic } from "./shared";

export const adjustNumbersCommand: CommandDefinition = {
  id: "textPowerTools.adjustNumbers",
  cliName: "cmd-adjust-numbers",
  title: "Adjust Numbers (Increment / Decrement)",
  category: "Convert",
  kind: "transform",
  keywords: [
    "increase",
    "decrease",
    "increment",
    "decrement",
    "add",
    "subtract",
    "decimal",
    "hex",
    "math",
    "calculate",
    "calc",
    "arithmetic",
  ],
  parameters: [
    {
      name: "base",
      label: "Base",
      type: "select",
      defaultValue: "decimal",
      options: [
        { title: "Decimal", value: "decimal" },
        { title: "Hexadecimal", value: "hex" },
        { title: "Calculate Expression", value: "calculate" },
      ],
    },
    { name: "increment", label: "Increment", type: "number", defaultValue: "1", required: false },
    { name: "arithmetic", label: "Bit Width", type: "select", defaultValue: "arbitrary", options: ARITHMETIC_OPTIONS },
    {
      name: "occurrence",
      label: "Occurrence (all or 1, 2, ...)",
      type: "text",
      defaultValue: "all",
      placeholder: "all",
      required: false,
      inline: false,
    },
    {
      name: "minValue",
      label: "Minimum Value (optional)",
      type: "float",
      placeholder: "No minimum",
      required: false,
      inline: false,
    },
    {
      name: "maxValue",
      label: "Maximum Value (optional)",
      type: "float",
      placeholder: "No maximum",
      required: false,
      inline: false,
    },
    {
      name: "calcScope",
      label: "Calculation Scope",
      type: "select",
      defaultValue: "whole",
      inline: false,
      options: [
        { title: "Whole input", value: "whole" },
        { title: "Each line", value: "eachLine" },
      ],
    },
    {
      name: "appendResult",
      label: "Append Result (expr = value)",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (replace with result)", value: "no" },
        { title: "Yes (append = result)", value: "yes" },
      ],
    },
  ],
  execute: (ctx) => {
    if (ctx.params.base === "calculate") {
      return calculateArithmetic(ctx.input, {
        scope: ctx.params.calcScope === "eachLine" ? "eachLine" : "whole",
        appendResult: ctx.params.appendResult === "yes",
      });
    }
    const base: AdjustBase = ctx.params.base === "hex" ? "hex" : "decimal";
    const increment = parseStrictDecimalBigInt(ctx.params.increment, "1", "Increment");
    return adjustNumbers(ctx.input, {
      base,
      increment,
      arithmetic: parseArithmetic(ctx.params.arithmetic),
      occurrence: ctx.params.occurrence,
      minValue: ctx.params.minValue,
      maxValue: ctx.params.maxValue,
      settings: ctx.settings,
    });
  },
};
