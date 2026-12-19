import type { Tool } from "@raycast/api";
import { openHeater } from "../lib/config";
import { TIMER_LABEL } from "../lib/dps";
import type { Timer } from "../lib/dps";
import { HEATER_ERROR_MESSAGE } from "../lib/errors";
import { toolLog } from "../lib/log";
import { toolError, toolResult } from "../lib/tool-result";

const TIMERS = Object.keys(TIMER_LABEL) as Timer[];

type Input = {
  /** When the heater turns itself off: "1h" to "6h" for that many hours, or "cancel" to remove the timer. */
  timer: "cancel" | "1h" | "2h" | "3h" | "4h" | "5h" | "6h";
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  // Only allowlisted values are named; anything else is rejected by the tool, so skip confirming it (Codex R17-1).
  if (!Object.hasOwn(TIMER_LABEL, input.timer)) return undefined;
  return {
    message:
      input.timer === "cancel" ? "Turn off the heater's timer?" : `Turn the heater off in ${TIMER_LABEL[input.timer]}?`,
  };
};

export default async function (input: Input) {
  toolLog.debug("Tool invoked", { tool: "set-timer", input: { timer: input.timer } });
  const timer = TIMERS.find((t) => t === input.timer);
  if (!timer) return { ok: false as const, error: HEATER_ERROR_MESSAGE["invalid-input"] };
  try {
    return await openHeater(async (heater) => toolResult(heater, await heater.setTimer(timer)));
  } catch (error) {
    return toolError(error);
  }
}
