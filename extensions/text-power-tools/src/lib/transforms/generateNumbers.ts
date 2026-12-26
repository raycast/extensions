import { randomBytes } from "crypto";
import RomanNumeral from "js-roman-numerals";
import { normalizeCount } from "../params";
import { TransformSettings, joinLines } from "../types";
import { NumeralSystem } from "./numbers";

function randomBigIntBelow(bound: bigint): bigint {
  if (bound <= 1n) {
    return 0n;
  }
  const bitLength = (bound - 1n).toString(2).length;
  const byteLength = Math.ceil(bitLength / 8);
  const topByteBits = bitLength % 8;
  const topByteMask = topByteBits === 0 ? 0xff : (1 << topByteBits) - 1;

  while (true) {
    const bytes = randomBytes(byteLength);
    bytes[0] &= topByteMask;
    let value = 0n;
    for (const byte of bytes) {
      value = (value << 8n) | BigInt(byte);
    }
    if (value < bound) {
      return value;
    }
  }
}

export function generateRandomIntegerFromRange(
  numeralSystem: "decimal" | "hexadecimal",
  rangeStart: bigint,
  rangeEnd: bigint,
  count: number,
  settings: TransformSettings,
): string {
  const n = normalizeCount(count);
  const min = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
  const max = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
  const span = max - min + 1n;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const val = min + randomBigIntBelow(span);
    if (numeralSystem === "hexadecimal") {
      let s = val.toString(16);
      if (settings.insertUppercaseHexNumbers) {
        s = s.toLocaleUpperCase();
      }
      out.push(s);
    } else {
      out.push(val.toString(10));
    }
  }
  return joinLines(out);
}

function formatReal(value: number): string {
  const text = value.toString();
  if (!/e/i.test(text) || (value !== 0 && Math.abs(value) < 1e-20)) {
    return text;
  }
  return value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 });
}

export function generateRandomRealFromRange(rangeStart: number, rangeEnd: number, count: number): string {
  if (!Number.isFinite(rangeStart) || !Number.isFinite(rangeEnd)) {
    throw new Error("Range start and end must be valid finite numbers.");
  }
  const min = Math.min(rangeStart, rangeEnd);
  const max = Math.max(rangeStart, rangeEnd);
  const span = max - min;
  if (!Number.isFinite(span)) {
    throw new Error("Range start and end must be valid finite numbers.");
  }
  const n = normalizeCount(count);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const value = Math.random() * span + min;
    out.push(formatReal(value));
  }
  return joinLines(out);
}

export function generateNumberSequence(
  numeralSystem: NumeralSystem,
  start: bigint,
  increment: bigint,
  count: number,
  settings: TransformSettings,
): string {
  if (increment === 0n) {
    throw new Error("Increment must be a non-zero number.");
  }
  const n = normalizeCount(count);
  const items: string[] = [];
  let current = start;
  for (let i = 0; i < n; i++) {
    if (numeralSystem === "roman") {
      if (current < 1n || current > 3999n) {
        items.push(current.toString());
      } else {
        items.push(new RomanNumeral(Number(current)).toString());
      }
    } else if (numeralSystem === "hexadecimal") {
      let s = current.toString(16);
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
