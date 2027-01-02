import { ExecutionResult, TransformSettings, joinLines, splitLinesPreserveEmpty } from "../types";

export type NumeralSystem = "decimal" | "hexadecimal" | "roman";
export type NumberArithmetic = 8 | 16 | 32 | 64;

const DECIMAL_NUMBER_REGEX = /^-?\d+$/;
const SIGNED_HEX_REGEX = /^-?(?:0x)?[0-9A-Fa-f]+$/i;
const UNSIGNED_HEX_REGEX = /^(?:0x)?[0-9A-Fa-f]+$/i;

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
    const digits = (isSigned ? raw.substring(1) : raw).replace(/^0x/i, "");
    const num = isSigned ? -BigInt(`0x${digits}`) : BigInt(`0x${digits}`);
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

  for (const originalLine of lines) {
    if (originalLine.trim().length === 0) {
      outputLines.push(originalLine);
      continue;
    }
    const line = originalLine.trim();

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
      outputLines.push(originalLine);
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

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type DigitSystem = "latin" | "persian" | "arabic";

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const NON_LATIN_THOUSANDS_SEP = "٬";
const NON_LATIN_DECIMAL_SEP = "٫";

function toLatinDigits(text: string): string {
  let out = "";
  for (const ch of text) {
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx !== -1) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx !== -1) {
      out += String(aIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

function mapDigits(text: string, digits: DigitSystem): string {
  if (digits === "latin") {
    return text;
  }
  const target = digits === "persian" ? PERSIAN_DIGITS : ARABIC_DIGITS;
  return text.replace(/[0-9]/g, (d) => target[Number(d)]);
}

export function commaizeNumbers(
  input: string,
  mode: "add" | "remove" = "add",
  separator: "," | "_" | " " = ",",
  digits: DigitSystem = "latin",
  decimalSeparator = ".",
): string {
  if (mode === "remove") {
    if (digits === "latin") {
      const sep = escapeRegExp(separator);
      return input.replace(new RegExp(`(?<![\\w.]|\\d${sep})\\d{1,3}(?:${sep}\\d{3})+(?![\\w]|${sep}\\d)`, "g"), (m) =>
        m.split(separator).join(""),
      );
    }
    const effectiveSep = separator === "," ? NON_LATIN_THOUSANDS_SEP : separator;
    const sep = escapeRegExp(effectiveSep);
    const digitChar = "[0-9۰-۹٠-٩]";
    return input.replace(
      new RegExp(
        `(?<![\\w.۰-۹٠-٩]|${digitChar}${sep})${digitChar}{1,3}(?:${sep}${digitChar}{3})+(?![\\w۰-۹٠-٩]|${sep}${digitChar})`,
        "g",
      ),
      (m) => mapDigits(toLatinDigits(m.split(effectiveSep).join("")), digits),
    );
  }

  if (digits === "latin" && decimalSeparator === ".") {
    return input.replace(
      /(?<![\w.,])(?<!\w-)(-?\d{4,})(\.\d+)?(?!\w|-\d)/g,
      (_match, intPart: string, fracPart?: string) => {
        const sign = intPart.startsWith("-") ? "-" : "";
        const rawDigits = sign ? intPart.slice(1) : intPart;
        const grouped = rawDigits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
        return `${sign}${grouped}${fracPart ?? ""}`;
      },
    );
  }

  const effectiveSep = digits !== "latin" && separator === "," ? NON_LATIN_THOUSANDS_SEP : separator;
  const effectiveDec =
    digits !== "latin" && (!decimalSeparator || decimalSeparator === ".")
      ? NON_LATIN_DECIMAL_SEP
      : decimalSeparator || ".";

  return input.replace(
    /(?<![\w.,۰-۹٠-٩])(?<!\w-)(-?[0-9۰-۹٠-٩]+)(?:[.\u066B]([0-9۰-۹٠-٩]+))?(?![\w۰-۹٠-٩]|-\d)/g,
    (_match, intPart: string, fracDigits?: string) => {
      const sign = intPart.startsWith("-") ? "-" : "";
      const latinInt = toLatinDigits(sign ? intPart.slice(1) : intPart);
      const groupedInt = latinInt.length >= 4 ? latinInt.replace(/\B(?=(\d{3})+(?!\d))/g, effectiveSep) : latinInt;
      const mappedInt = mapDigits(groupedInt, digits);
      if (fracDigits === undefined) {
        return `${sign}${mappedInt}`;
      }
      const mappedFrac = mapDigits(toLatinDigits(fracDigits), digits);
      return `${sign}${mappedInt}${effectiveDec}${mappedFrac}`;
    },
  );
}
