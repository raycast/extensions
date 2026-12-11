import { LEVEL_LABEL, MODE_LABEL, TIMER_LABEL } from "./dps";
import type { HeaterState, Unit } from "./dps";
import { HEATER_ERROR_MESSAGE, HeaterError } from "./errors";
import type { Heater, OpResult } from "./heater";
import { errorCode, toolLog } from "./log";
import { convert, formatTemp } from "./temperature";

export interface ToolSuccess {
  ok: true;
  power: boolean;
  mode: string;
  powerLevel: string;
  targetTemperature: string;
  roomTemperature: string;
  heating: boolean;
  timer: string;
  childLock: boolean;
  notes: string[];
}

export interface ToolFailure {
  ok: false;
  error: string;
}

export type ToolResult = ToolSuccess | ToolFailure;

/** Summarizes the heater state for the AI. "follow" shows temperatures in the unit the heater itself uses. */
export function summarize(state: HeaterState, displayUnit: "follow" | Unit, notes: string[]): ToolSuccess {
  const unit = displayUnit === "follow" ? state.unit : displayUnit;
  const show = (value: number) => formatTemp(convert(value, state.unit, unit), unit);
  return {
    ok: true,
    power: state.power,
    mode: MODE_LABEL[state.mode],
    powerLevel: LEVEL_LABEL[state.level],
    targetTemperature: show(state.target),
    roomTemperature: show(state.room),
    heating: state.heating,
    timer: state.timer === "cancel" ? TIMER_LABEL.cancel : `${state.timerLeftMinutes} min left`,
    childLock: state.lock,
    notes,
  };
}

export function toolResult(heater: Heater, { state, notes }: OpResult): ToolSuccess {
  toolLog.debug("Tool succeeded", { notes });
  return summarize(state, heater.displayUnit(state), notes);
}

/** Never surfaces raw error text: only a HeaterError's own message reaches the AI. */
export function toolError(error: unknown): ToolFailure {
  toolLog.error("Tool failed", { code: errorCode(error) });
  return { ok: false, error: error instanceof HeaterError ? error.message : HEATER_ERROR_MESSAGE.unreachable };
}
