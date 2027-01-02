import {
  setpointRangeForMode,
  type AcMode,
  type AcState,
  type SetpointLimits,
} from "@oscartbeaumont/airtouch";
import { formatMode } from "./format";

export type SetpointValidation =
  { ok: true; value: number | undefined } | { ok: false; error: string };

export function setpointRangeForTarget(
  ac: AcState,
  requestedMode?: AcMode,
): SetpointLimits | null {
  return setpointRangeForMode(ac.setpointRanges, requestedMode ?? ac.mode);
}

/** Parse and validate a target temperature field. Empty input means "leave unchanged". */
export function validateSetpointInput(
  raw: string,
  range: SetpointLimits | null,
  modeLabel: string,
  options: { required?: boolean } = {},
): SetpointValidation {
  const trimmed = raw
    .trim()
    .replace(/\s*°?c$/i, "")
    .replace(",", ".");
  if (trimmed === "") {
    if (options.required) {
      return { ok: false, error: "Enter a target temperature in °C." };
    }
    return { ok: true, value: undefined };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { ok: false, error: "Enter a temperature in °C, for example 22.5." };
  }
  const value = Math.round(parsed * 10) / 10;
  if (!range) {
    return {
      ok: false,
      error: `Cannot validate a target temperature for ${modeLabel} mode because the cool and heat ranges do not overlap.`,
    };
  }
  if (value < range.min || value > range.max) {
    return {
      ok: false,
      error: `Enter a temperature from ${range.min} to ${range.max}°C for ${modeLabel} mode.`,
    };
  }
  return { ok: true, value };
}

export function validateSetpointForAc(
  raw: string,
  ac: AcState,
  requestedMode?: AcMode,
  options: { required?: boolean } = {},
): SetpointValidation {
  if (!ac.capabilitiesKnown) {
    return {
      ok: false,
      error:
        "The console did not report this unit's capabilities, so a target temperature cannot be validated.",
    };
  }
  const effectiveMode = requestedMode ?? ac.mode;
  const range = setpointRangeForTarget(ac, requestedMode);
  return validateSetpointInput(raw, range, formatMode(effectiveMode), options);
}
