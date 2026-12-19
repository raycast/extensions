import type { Tool } from "@raycast/api";
import { openHeater } from "../lib/config";
import { LEVEL_LABEL } from "../lib/dps";
import type { Level } from "../lib/dps";
import { HEATER_ERROR_MESSAGE } from "../lib/errors";
import { toolLog } from "../lib/log";
import { toolError, toolResult } from "../lib/tool-result";

const LEVELS = Object.keys(LEVEL_LABEL) as Level[];

type Input = {
  /** The heating power: "level_1" is 750 W and "level_2" is 1500 W. */
  level: "level_1" | "level_2";
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  // Only allowlisted values are named; anything else is rejected by the tool, so skip confirming it (Codex R17-1).
  if (!Object.hasOwn(LEVEL_LABEL, input.level)) return undefined;
  return {
    message: `Set the heater's power level to ${LEVEL_LABEL[input.level]}? This turns the heater on if it's off.`,
  };
};

export default async function (input: Input) {
  toolLog.debug("Tool invoked", { tool: "set-power-level", input: { level: input.level } });
  const level = LEVELS.find((l) => l === input.level);
  if (!level) return { ok: false as const, error: HEATER_ERROR_MESSAGE["invalid-input"] };
  try {
    return await openHeater(async (heater) => toolResult(heater, await heater.setLevel(level)));
  } catch (error) {
    return toolError(error);
  }
}
