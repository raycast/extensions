import { parseIntParam } from "../../params";
import { ScientificDirection, convertScientific } from "../../transforms/convert/scientific";
import { CommandDefinition } from "../../types";

export const convertScientificCommand: CommandDefinition = {
  id: "textPowerTools.convertScientific",
  cliName: "cmd-convert-scientific",
  title: "Convert Scientific Notation",
  category: "Convert",
  kind: "transform",
  keywords: ["scientific", "exponent", "notation", "decimal", "float", "engineering", "1e3"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "toDecimal",
      options: [
        { title: "Scientific → Decimal", value: "toDecimal" },
        { title: "Decimal → Scientific", value: "toScientific" },
        { title: "Decimal → Engineering (exp × 3)", value: "toEngineering" },
      ],
    },
    {
      name: "precision",
      label: "Significant Digits (optional)",
      type: "number",
      placeholder: "Auto",
      required: false,
    },
  ],
  execute: (ctx) => {
    const direction: ScientificDirection =
      ctx.params.direction === "toScientific"
        ? "toScientific"
        : ctx.params.direction === "toEngineering"
          ? "toEngineering"
          : "toDecimal";
    const rawPrecision = ctx.params.precision?.trim() ?? "";
    const precision = rawPrecision === "" ? undefined : parseIntParam(rawPrecision, 6, "Significant Digits");
    return convertScientific(ctx.input, direction, precision);
  },
};
