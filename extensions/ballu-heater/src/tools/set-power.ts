import type { Tool } from "@raycast/api";
import { openHeater } from "../lib/config";
import { HEATER_ERROR_MESSAGE } from "../lib/errors";
import { toolLog } from "../lib/log";
import { toolError, toolResult } from "../lib/tool-result";

type Input = {
  /** true turns the heater on, false turns it off. */
  on: boolean;
};

// Only turning the heater on asks first. Returning undefined skips the confirmation.
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (input.on !== true) return undefined;
  return { message: "Turn the heater on? It can draw up to 1500 W." };
};

export default async function (input: Input) {
  toolLog.debug("Tool invoked", { tool: "set-power", input: { on: input.on } });
  if (typeof input.on !== "boolean") return { ok: false as const, error: HEATER_ERROR_MESSAGE["invalid-input"] };
  try {
    return await openHeater(async (heater) => toolResult(heater, await heater.setPower(input.on)));
  } catch (error) {
    return toolError(error);
  }
}
