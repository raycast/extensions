import type { Tool } from "@raycast/api";
import { openHeater } from "../lib/config";
import { HEATER_ERROR_MESSAGE } from "../lib/errors";
import { toolLog } from "../lib/log";
import { toolError, toolResult } from "../lib/tool-result";

type Input = {
  /** The target temperature in the user's display unit, as returned by get-heater-status. A whole number. */
  temperature: number;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  // Never echo an invalid argument; the tool rejects it without touching the heater (Codex R17-1).
  if (typeof input.temperature !== "number" || !Number.isFinite(input.temperature)) return undefined;
  return {
    message: `Set the heater's target temperature to ${Math.round(input.temperature)}°? The heater's range or the overheating cap may adjust it. This turns the heater on if it's off.`,
  };
};

export default async function (input: Input) {
  toolLog.debug("Tool invoked", { tool: "set-temperature", input: { temperature: input.temperature } });
  if (typeof input.temperature !== "number" || !Number.isFinite(input.temperature)) {
    return { ok: false as const, error: HEATER_ERROR_MESSAGE["invalid-temperature"] };
  }
  try {
    return await openHeater(async (heater) => toolResult(heater, await heater.setTemperature(input.temperature)));
  } catch (error) {
    return toolError(error);
  }
}
