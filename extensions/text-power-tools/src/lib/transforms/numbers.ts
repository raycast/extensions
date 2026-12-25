import { ExecutionResult, TransformSettings, joinLines, splitLinesPreserveEmpty } from "../types";

export type NumeralSystem = "decimal" | "hexadecimal" | "roman";
export type NumberArithmetic = 8 | 16 | 32 | 64;

const DECIMAL_NUMBER_REGEX = /^-?\d+$/;
const SIGNED_HEX_REGEX = /^-?[0-9A-Fa-f]+$/;
const UNSIGNED_HEX_REGEX = /^[0-9A-Fa-f]+$/;

type ArithmeticRange = { min: bigint; max: bigint };

const UNSIGNED_RANGES: Record<NumberArithmetic, ArithmeticRange> = {
  8: { min: 0n, max: 255n },
  16: { min: 0n, max: 65_535n },
  32: { min: 0n, max: 4_294_967_295n },
  64: { min: 0n, max: 18_446_744_073_709_551_615n },
};

const SIGNED_RANGES: Record<NumberArithmetic, ArithmeticRange> = {
  8: { min: -128n, max: 127n },
  16: { min: -32_768n, max: 32_767n },
  32: { min: -2_147_483_648n, max: 2_147_483_647n },
  64: { min: -9_223_372_036_854_775_808n, max: 9_223_372_036_854_775_807n },
};

function parseHexBigInt(raw: string, arithmetic?: NumberArithmetic): bigint | null {
  try {
    const isSigned = raw[0] === "-";
    const num = isSigned ? -BigInt(`0x${raw.substring(1)}`) : BigInt(`0x${raw}`);
    if (arithmetic !== undefined) {
      if (num > UNSIGNED_RANGES[arithmetic].max || num < UNSIGNED_RANGES[arithmetic].min) {
        return null;
      }
    }
    return num;
  } catch {
    return null;
  }
}

function parseDecimalBigInt(raw: string, arithmetic?: NumberArithmetic): bigint | null {
  try {
    const num = BigInt(raw);
    if (arithmetic !== undefined) {
      if (num > SIGNED_RANGES[arithmetic].max || num < SIGNED_RANGES[arithmetic].min) {
        return null;
      }
    }
    return num;
  } catch {
    return null;
  }
}

export function convertNumbers(
  input: string,
  options: {
    source: "decimal" | "hexadecimal";
    target: "decimal" | "hexadecimal";
    arithmetic?: NumberArithmetic;
    increment?: bigint;
    settings: TransformSettings;
  },
): ExecutionResult {
  const { source, target, arithmetic, increment, settings } = options;
  const lines = splitLinesPreserveEmpty(input);
  const outputLines: string[] = [];
  let hasValid = false;
  let hasInvalid = false;

  for (const line of lines) {
    if (line.length === 0 || /^\s+$/.test(line)) {
      outputLines.push(line);
      continue;
    }

    let num: bigint | null = null;
    if (
      source === "hexadecimal" &&
      ((arithmetic === undefined && SIGNED_HEX_REGEX.test(line)) ||
        (arithmetic !== undefined && UNSIGNED_HEX_REGEX.test(line)))
    ) {
      num = parseHexBigInt(line, arithmetic);
    } else if (source === "decimal" && DECIMAL_NUMBER_REGEX.test(line)) {
      num = parseDecimalBigInt(line, arithmetic);
    }

    if (num === null) {
      hasInvalid = true;
      outputLines.push(line);
      continue;
    }

    if (typeof increment === "bigint") {
      num += increment;
    }

    let replaced: string;
    if (target === "decimal") {
      if (arithmetic !== undefined) {
        num = BigInt.asIntN(arithmetic, num);
      }
      replaced = num.toString(10);
    } else {
      if (arithmetic !== undefined) {
        num = BigInt.asUintN(arithmetic, num);
      }
      replaced = num.toString(16);
    }

    if (settings.insertUppercaseHexNumbers) {
      replaced = replaced.toLocaleUpperCase();
    }

    outputLines.push(replaced);
    hasValid = true;
  }

  if (hasInvalid && !hasValid) {
    throw new Error("Failed to parse any lines as numbers.");
  }

  return {
    output: joinLines(outputLines),
    warning: hasInvalid ? "Some lines could not be parsed as numbers and were left unchanged." : undefined,
  };
}

export function commaizeNumbers(
  input: string,
  mode: "add" | "remove" = "add",
  separator: "," | "_" | " " = ",",
): string {
  if (mode === "remove") {
    return input.replace(/(\d)[,_ ](?=\d{3}(?!\d))/g, "$1");
  }

  return input.replace(/(?<![\d.,_])(-?\d{4,})(\.\d+)?(?![\d_])/g, (_match, intPart: string, fracPart?: string) => {
    const sign = intPart.startsWith("-") ? "-" : "";
    const digits = sign ? intPart.slice(1) : intPart;
    const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
    return `${sign}${grouped}${fracPart ?? ""}`;
  });
}
