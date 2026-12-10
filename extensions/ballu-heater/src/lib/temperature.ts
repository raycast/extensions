import type { HeaterState, Unit } from "./dps";
import { HeaterError } from "./errors";

export type DisplayUnit = Unit;

export const toC = (f: number): number => Math.round(((f - 32) * 5) / 9);
export const toF = (c: number): number => Math.round((c * 9) / 5 + 32);

export function convert(value: number, from: Unit, to: Unit): number {
  if (from === to) return value;
  return to === "c" ? toC(value) : toF(value);
}

/** Enough steps to cross any rounding gap: one °C is 1.8°F, so a °F setting changes the °C shown within two steps. */
const MAX_STEPS = 3;

/**
 * The nearest heater setting, in `direction`, whose value shown in the display unit differs from the current one, so a
 * one-step raise or lower always changes what the user sees. Not clamped: range and cap apply where it is written.
 */
export function nextTarget(current: number, heaterUnit: Unit, displayUnit: Unit, direction: 1 | -1): number {
  const shown = convert(current, heaterUnit, displayUnit);
  let next = current + direction;
  for (let i = 1; i < MAX_STEPS && convert(next, heaterUnit, displayUnit) === shown; i++) next += direction;
  return next;
}

export const RANGE: Record<Unit, { min: number; max: number }> = {
  f: { min: 40, max: 86 },
  c: { min: 5, max: 30 },
};

export const CAP: Record<Unit, number> = { f: 80, c: 27 };

/** Compares the target with the cap in the heater's own unit, so a converted display value can't misreport it. */
export function isOverCap(state: HeaterState): boolean {
  return state.target > CAP[state.unit];
}

export function formatTemp(value: number, unit: Unit): string {
  return `${value}°${unit.toUpperCase()}`;
}

export interface PlannedTarget {
  value: number;
  heaterUnit: Unit;
  capped: boolean;
  clampedTo?: "min" | "max";
}

export function planTarget(
  input: number,
  inputUnit: Unit,
  heaterUnit: Unit,
  preventOverheating: boolean,
): PlannedTarget {
  if (!Number.isFinite(input)) throw new HeaterError("invalid-temperature");
  const { min, max } = RANGE[heaterUnit];
  let value = convert(Math.round(input), inputUnit, heaterUnit);
  let clampedTo: PlannedTarget["clampedTo"];
  if (value < min) {
    value = min;
    clampedTo = "min";
  } else if (value > max) {
    value = max;
    clampedTo = "max";
  }
  const capped = preventOverheating && value > CAP[heaterUnit];
  if (capped) value = CAP[heaterUnit];
  return { value, heaterUnit, capped, ...(clampedTo && { clampedTo }) };
}
