import RomanNumeral from "js-roman-numerals";
import { TransformSettings, joinLines } from "../types";
import { NumeralSystem } from "./numbers";

export function generateRandomNumbersFromRange(
  numeralSystem: "decimal" | "hexadecimal",
  isFloatingPoint: boolean,
  rangeStart: number,
  rangeEnd: number,
  count: number,
  settings: TransformSettings,
): string {
  if (Number.isNaN(rangeStart) || Number.isNaN(rangeEnd)) {
    throw new Error("Range start and end must be valid numbers.");
  }
  const n = Math.max(1, Math.min(1000, Math.floor(count || 1)));
  const min = Math.min(rangeStart, rangeEnd);
  const max = Math.max(rangeStart, rangeEnd);
  const intMin = Math.ceil(min);
  const intMax = Math.floor(max);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const val = isFloatingPoint
      ? Math.random() * (max - min) + min
      : Math.floor(Math.random() * (intMax - intMin + 1)) + intMin;
    if (numeralSystem === "hexadecimal") {
      let s = Math.trunc(val).toString(16);
      if (settings.insertUppercaseHexNumbers) {
        s = s.toLocaleUpperCase();
      }
      out.push(s);
    } else {
      out.push(val.toString());
    }
  }
  return joinLines(out);
}

export function generateNumberSequence(
  numeralSystem: NumeralSystem,
  start: number,
  increment: number,
  count: number,
  settings: TransformSettings,
): string {
  if (Number.isNaN(start)) {
    throw new Error("Starting number is not valid.");
  }
  if (Number.isNaN(increment) || increment === 0) {
    throw new Error("Increment must be a non-zero number.");
  }
  const n = Math.max(1, Math.min(1000, Math.floor(count || 10)));
  const items: string[] = [];
  let current = start;
  for (let i = 0; i < n; i++) {
    if (numeralSystem === "roman") {
      if (current < 1 || current > 3999) {
        items.push(current.toString());
      } else {
        items.push(new RomanNumeral(current).toString());
      }
    } else if (numeralSystem === "hexadecimal") {
      let s = Math.trunc(current).toString(16);
      if (settings.insertUppercaseHexNumbers) {
        s = s.toLocaleUpperCase();
      }
      items.push(s);
    } else {
      items.push(current.toString());
    }
    current += increment;
  }
  return joinLines(items);
}
