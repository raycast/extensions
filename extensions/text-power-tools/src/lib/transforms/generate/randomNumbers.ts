import { randomBytes } from "node:crypto";
import { normalizeCount } from "../../params";
import { TransformSettings, joinLines } from "../../types";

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

function formatIntValue(val: bigint, numeralSystem: "decimal" | "hexadecimal", settings: TransformSettings): string {
  if (numeralSystem === "hexadecimal") {
    let s = val.toString(16);
    if (settings.insertUppercaseHexNumbers) {
      s = s.toLocaleUpperCase();
    }
    return s;
  }
  return val.toString(10);
}

export function generateRandomIntegerFromRange(
  numeralSystem: "decimal" | "hexadecimal",
  rangeStart: bigint,
  rangeEnd: bigint,
  count: number,
  settings: TransformSettings,
  options: { unique?: boolean } = {},
): string {
  const n = normalizeCount(count);
  const min = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
  const max = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
  const span = max - min + 1n;

  if (options.unique) {
    const nBig = BigInt(n);
    if (span < nBig) {
      const minLabel = formatIntValue(min, numeralSystem, settings);
      const maxLabel = formatIntValue(max, numeralSystem, settings);
      throw new Error(
        `Cannot generate ${n} unique values from range [${minLabel}, ${maxLabel}] (only ${span} distinct values available).`,
      );
    }
    // Floyd's algorithm: O(n) uniform sampling without replacement for arbitrary BigInt spans.
    const chosen = new Set<bigint>();
    const offsets: bigint[] = [];
    for (let j = span - nBig; j < span; j++) {
      const t = randomBigIntBelow(j + 1n);
      const pick = chosen.has(t) ? j : t;
      chosen.add(pick);
      offsets.push(pick);
    }
    // Fisher-Yates shuffle so output order is uniformly random.
    for (let i = offsets.length - 1; i > 0; i--) {
      const j = Number(randomBigIntBelow(BigInt(i + 1)));
      const tmp = offsets[i];
      offsets[i] = offsets[j];
      offsets[j] = tmp;
    }
    return joinLines(offsets.map((offset) => formatIntValue(min + offset, numeralSystem, settings)));
  }

  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const val = min + randomBigIntBelow(span);
    out.push(formatIntValue(val, numeralSystem, settings));
  }
  return joinLines(out);
}

export interface RandomRealOptions {
  decimals?: number;
  unique?: boolean;
}

const MAX_RANDOM_DECIMALS = 20;

function numberToPlainDecimalString(value: number): string {
  if (value === 0) {
    return "0";
  }
  const raw = value.toString();
  if (!/e/i.test(raw)) {
    return raw;
  }
  const negative = raw.startsWith("-");
  const [mantissa, expStr] = (negative ? raw.slice(1) : raw).split(/e/i);
  const exp = Number(expStr);
  const [intPart, fracPart = ""] = mantissa.split(".");
  const digits = intPart + fracPart;
  const decimalPos = intPart.length + exp;
  let body: string;
  if (decimalPos <= 0) {
    body = `0.${"0".repeat(-decimalPos)}${digits}`;
  } else if (decimalPos >= digits.length) {
    body = `${digits}${"0".repeat(decimalPos - digits.length)}`;
  } else {
    body = `${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`;
  }
  return negative ? `-${body}` : body;
}

function scaleDecimalBound(value: number, decimals: number, mode: "ceil" | "floor"): bigint {
  const plain = numberToPlainDecimalString(value);
  const negative = plain.startsWith("-");
  const abs = negative ? plain.slice(1) : plain;
  const [intPart, fracPart = ""] = abs.split(".");
  const keepFrac = fracPart.slice(0, decimals).padEnd(decimals, "0");
  const extraFrac = fracPart.slice(decimals);
  const hasRemainder = /[1-9]/.test(extraFrac);
  const mag = BigInt(intPart + keepFrac);
  let scaled = negative ? -mag : mag;
  if (hasRemainder) {
    if (mode === "ceil" && !negative) {
      scaled += 1n;
    } else if (mode === "floor" && negative) {
      scaled -= 1n;
    }
  }
  return scaled;
}

function formatScaledBigInt(value: bigint, decimals: number): string {
  if (decimals === 0) {
    return value.toString(10);
  }
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString(10).padStart(decimals + 1, "0");
  const intPart = digits.slice(0, digits.length - decimals);
  const fracPart = digits.slice(digits.length - decimals);
  return `${negative ? "-" : ""}${intPart}.${fracPart}`;
}

function formatReal(value: number): string {
  const text = value.toString();
  if (!/e/i.test(text) || (value !== 0 && Math.abs(value) < 1e-20)) {
    return text;
  }
  return value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 });
}

export function generateRandomRealFromRange(
  rangeStart: number,
  rangeEnd: number,
  count: number,
  options: RandomRealOptions = {},
): string {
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

  if (options.decimals !== undefined) {
    const decimals = options.decimals;
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_RANDOM_DECIMALS) {
      throw new Error(`Decimal places must be an integer between 0 and ${MAX_RANDOM_DECIMALS}.`);
    }
    const minScaled = scaleDecimalBound(min, decimals, "ceil");
    const maxScaled = scaleDecimalBound(max, decimals, "floor");
    if (maxScaled < minScaled) {
      throw new Error(
        `No values with ${decimals} decimal ${decimals === 1 ? "place" : "places"} exist in range [${min}, ${max}].`,
      );
    }
    const scaledSpan = maxScaled - minScaled + 1n;
    if (options.unique) {
      const nBig = BigInt(n);
      if (scaledSpan < nBig) {
        const minLabel = formatScaledBigInt(minScaled, decimals);
        const maxLabel = formatScaledBigInt(maxScaled, decimals);
        throw new Error(
          `Cannot generate ${n} unique values from range [${minLabel}, ${maxLabel}] at ${decimals} decimal ${decimals === 1 ? "place" : "places"} (only ${scaledSpan} distinct values available).`,
        );
      }
      const chosen = new Set<bigint>();
      const offsets: bigint[] = [];
      for (let j = scaledSpan - nBig; j < scaledSpan; j++) {
        const t = randomBigIntBelow(j + 1n);
        const pick = chosen.has(t) ? j : t;
        chosen.add(pick);
        offsets.push(pick);
      }
      for (let i = offsets.length - 1; i > 0; i--) {
        const j = Number(randomBigIntBelow(BigInt(i + 1)));
        const tmp = offsets[i];
        offsets[i] = offsets[j];
        offsets[j] = tmp;
      }
      return joinLines(offsets.map((offset) => formatScaledBigInt(minScaled + offset, decimals)));
    }
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      out.push(formatScaledBigInt(minScaled + randomBigIntBelow(scaledSpan), decimals));
    }
    return joinLines(out);
  }

  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const value = Math.random() * span + min;
    out.push(formatReal(value));
  }
  return joinLines(out);
}
