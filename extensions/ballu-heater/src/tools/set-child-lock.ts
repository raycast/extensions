import type { Tool } from "@raycast/api";
import { openHeater } from "../lib/config";
import { HEATER_ERROR_MESSAGE } from "../lib/errors";
import { toolLog } from "../lib/log";
import { toolError, toolResult } from "../lib/tool-result";

type Input = {
  /** true locks the heater's control panel, false unlocks it. */
  on: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: input.on ? "Lock the heater's controls?" : "Unlock the heater's controls?",
});

export default async function (input: Input) {
  toolLog.debug("Tool invoked", { tool: "set-child-lock", input: { on: input.on } });
  if (typeof input.on !== "boolean") return { ok: false as const, error: HEATER_ERROR_MESSAGE["invalid-input"] };
  try {
    return await openHeater(async (heater) => toolResult(heater, await heater.setLock(input.on)));
  } catch (error) {
    return toolError(error);
  }
}
