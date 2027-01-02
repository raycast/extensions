import { parseIntParam } from "../../params";
import { RoundMode, roundFloats } from "../../transforms/convert/roundFloats";
import { CommandDefinition } from "../../types";

function parseRoundMode(raw: string | undefined): RoundMode {
  if (raw === "floor" || raw === "ceil" || raw === "trunc" || raw === "fixed" || raw === "sigFigs") {
    return raw;
  }
  return "round";
}

export const roundFloatsCommand: CommandDefinition = {
  id: "textPowerTools.roundFloats",
  cliName: "cmd-round-floats",
  title: "Round Floating-Point Numbers",
  category: "Convert",
  kind: "transform",
  keywords: [
    "round",
    "floor",
    "ceil",
    "trunc",
    "fixed",
    "sigfigs",
    "significant",
    "float",
    "decimal",
    "precision",
    "number",
  ],
  parameters: [
    { name: "decimals", label: "Decimal Places", type: "number", defaultValue: "2", required: false },
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "round",
      options: [
        { title: "Round", value: "round" },
        { title: "Floor", value: "floor" },
        { title: "Ceil", value: "ceil" },
        { title: "Truncate", value: "trunc" },
        { title: "Fixed (pad zeros)", value: "fixed" },
        { title: "Significant Figures", value: "sigFigs" },
      ],
    },
  ],
  execute: (ctx) =>
    roundFloats(ctx.input, parseIntParam(ctx.params.decimals, 2, "Decimal Places"), parseRoundMode(ctx.params.mode)),
};
