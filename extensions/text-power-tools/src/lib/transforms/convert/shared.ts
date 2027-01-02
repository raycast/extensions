import { TransformSettings } from "../../types";

export type NumberArithmetic = 8 | 16 | 32 | 64;
export type ArithmeticMode = "arbitrary" | "8" | "16" | "32" | "64";
export type NumberBase = "dec" | "hex" | "oct" | "bin" | "roman";
export type RadixBase = "dec" | "hex" | "oct" | "bin";

type ArithmeticRange = { min: bigint; max: bigint };

export const UNSIGNED_RANGES: Record<NumberArithmetic, ArithmeticRange> = {
  8: { min: 0n, max: 255n },
  16: { min: 0n, max: 65_535n },
  32: { min: 0n, max: 4_294_967_295n },
  64: { min: 0n, max: 18_446_744_073_709_551_615n },
};

export const SIGNED_RANGES: Record<NumberArithmetic, ArithmeticRange> = {
  8: { min: -128n, max: 127n },
  16: { min: -32_768n, max: 32_767n },
  32: { min: -2_147_483_648n, max: 2_147_483_647n },
  64: { min: -9_223_372_036_854_775_808n, max: 9_223_372_036_854_775_807n },
};

export const DECIMAL_REGEX = /^-?\d+$/;
const SIGNED_HEX_REGEX = /^-?(?:0x)?[0-9a-f]+$/i;
const UNSIGNED_HEX_REGEX = /^(?:0x)?[0-9a-f]+$/i;
const SIGNED_OCT_REGEX = /^-?(?:0o)?[0-7]+$/i;
const UNSIGNED_OCT_REGEX = /^(?:0o)?[0-7]+$/i;
const SIGNED_BIN_REGEX = /^-?(?:0b)?[01]+$/i;
const UNSIGNED_BIN_REGEX = /^(?:0b)?[01]+$/i;

export function checkRange(value: bigint, range: ArithmeticRange): bigint | null {
  return value >= range.min && value <= range.max ? value : null;
}

export function parseRadixBigInt(raw: string, base: RadixBase, arithmetic?: NumberArithmetic): bigint | null {
  try {
    if (base === "dec") {
      if (!DECIMAL_REGEX.test(raw)) {
        return null;
      }
      const num = BigInt(raw);
      return arithmetic === undefined ? num : checkRange(num, SIGNED_RANGES[arithmetic]);
    }

    const prefix = base === "hex" ? "0x" : base === "oct" ? "0o" : "0b";
    const regex =
      base === "hex"
        ? arithmetic === undefined
          ? SIGNED_HEX_REGEX
          : UNSIGNED_HEX_REGEX
        : base === "oct"
          ? arithmetic === undefined
            ? SIGNED_OCT_REGEX
            : UNSIGNED_OCT_REGEX
          : arithmetic === undefined
            ? SIGNED_BIN_REGEX
            : UNSIGNED_BIN_REGEX;

    if (!regex.test(raw)) {
      return null;
    }

    const isNegative = raw.startsWith("-");
    const digits = (isNegative ? raw.slice(1) : raw).replace(/^0[xob]/i, "");
    const magnitude = BigInt(`${prefix}${digits}`);
    const num = isNegative ? -magnitude : magnitude;
    return arithmetic === undefined ? num : checkRange(num, UNSIGNED_RANGES[arithmetic]);
  } catch {
    return null;
  }
}

export function formatRadixBigInt(
  num: bigint,
  target: RadixBase,
  arithmetic: NumberArithmetic | undefined,
  settings: TransformSettings,
): string {
  if (target === "dec") {
    const effective = arithmetic === undefined ? num : BigInt.asIntN(arithmetic, num);
    return effective.toString(10);
  }

  const effective = arithmetic === undefined ? num : BigInt.asUintN(arithmetic, num);
  const radix = target === "hex" ? 16 : target === "oct" ? 8 : 2;
  let formatted = effective.toString(radix);
  if (target === "hex" && settings.insertUppercaseHexNumbers) {
    formatted = formatted.toUpperCase();
  }
  return formatted;
}
