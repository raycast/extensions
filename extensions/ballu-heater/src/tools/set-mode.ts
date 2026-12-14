import type { Tool } from "@raycast/api";
import { loadConfig, openHeater, watchStateAfterModeChange } from "../lib/config";
import { MODE_LABEL } from "../lib/dps";
import type { HeaterState, Mode } from "../lib/dps";
import { HEATER_ERROR_MESSAGE } from "../lib/errors";
import { levelNote } from "../lib/level-watch";
import { toolLog } from "../lib/log";
import { summarize, toolError, toolResult } from "../lib/tool-result";

const UNREAD_NOTE = "Couldn't read the heater again after the mode change, so the power level may have changed.";

const MODES = Object.keys(MODE_LABEL) as Mode[];

type Input = {
  /** The heating mode: "comfort", "eco" or "boost". */
  mode: "comfort" | "eco" | "boost";
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  // Only allowlisted values are named; anything else is rejected by the tool, so skip confirming it (Codex R17-1).
  if (!Object.hasOwn(MODE_LABEL, input.mode)) return undefined;
  return { message: `Switch the heater to ${MODE_LABEL[input.mode]} mode? This turns the heater on if it's off.` };
};

export default async function (input: Input) {
  toolLog.debug("Tool invoked", { tool: "set-mode", input: { mode: input.mode } });
  const mode = MODES.find((m) => m === input.mode);
  if (!mode) return { ok: false as const, error: HEATER_ERROR_MESSAGE["invalid-input"] };
  try {
    let before: HeaterState | undefined;
    const result = await openHeater(async (heater) => {
      const res = await heater.setMode(mode);
      before = res.state;
      return toolResult(heater, res);
    });
    // The heater can change its power level a few seconds after a mode change (Eco switches to 1500 W on the tested
    // heater), so report the latest state it settles on, not the older snapshot.
    if (!before) return result;
    const { state: latest, failed } = await watchStateAfterModeChange(before);
    const changed = latest !== undefined && latest.level !== before.level;
    // A failed read means the older snapshot may be stale, so keep the confirmed summary and say so.
    if (failed && !changed) return { ...result, notes: [...result.notes, UNREAD_NOTE] };
    if (!latest) return result;
    const notes = changed ? [...result.notes, levelNote(latest)] : result.notes;
    return summarize(latest, loadConfig().settings.displayUnit, notes);
  } catch (error) {
    return toolError(error);
  }
}
