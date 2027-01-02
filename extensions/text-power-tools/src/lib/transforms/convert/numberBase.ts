import RomanNumeral from "js-roman-numerals";
import { ExecutionResult, TransformSettings, joinLines, splitLinesPreserveEmpty } from "../../types";
import { DECIMAL_REGEX, NumberArithmetic, NumberBase, formatRadixBigInt, parseRadixBigInt } from "./shared";

export type { NumberBase };
export type SourceNumberBase = "auto" | NumberBase;
export type NumberPrefixMode = "none" | "auto";
export type NumberGroupDigits = "none" | "4" | "8";

const BASE_PREFIXES: Partial<Record<NumberBase, string>> = {
  bin: "0b",
  oct: "0o",
  hex: "0x",
};

function groupDigitsFromRight(digits: string, groupSize: number): string {
  if (groupSize <= 0 || digits.length <= groupSize) {
    return digits;
  }
  const chunks: string[] = [];
  for (let end = digits.length; end > 0; end -= groupSize) {
    const start = Math.max(0, end - groupSize);
    chunks.push(digits.slice(start, end));
  }
  return chunks.reverse().join("_");
}

const STRICT_ROMAN_REGEX = /^(?=[IVXLCDM])M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/i;

function parseRomanBigInt(raw: string): bigint | null {
  if (!STRICT_ROMAN_REGEX.test(raw)) {
    return null;
  }
  const upper = raw.toUpperCase();
  try {
    // js-roman-numerals@1.1.0 rejects 3000..3999 strings ("MMM..."), so strip the leading 3000 when present.
    let value: number;
    if (upper.startsWith("MMM")) {
      const rest = upper.slice(3);
      value = rest.length === 0 ? 3000 : 3000 + new RomanNumeral(rest).toInt();
    } else {
      value = new RomanNumeral(upper).toInt();
    }
    if (!Number.isInteger(value) || value < 1 || value > 3999) {
      return null;
    }
    return BigInt(value);
  } catch {
    return null;
  }
}

function detectBase(raw: string): NumberBase | null {
  if (/^-?0x[0-9a-f]+$/i.test(raw)) {
    return "hex";
  }
  if (/^-?0b[01]+$/i.test(raw)) {
    return "bin";
  }
  if (/^-?0o[0-7]+$/i.test(raw)) {
    return "oct";
  }
  if (DECIMAL_REGEX.test(raw)) {
    return "dec";
  }
  if (STRICT_ROMAN_REGEX.test(raw)) {
    return "roman";
  }
  return null;
}

function formatBaseBigInt(
  num: bigint,
  target: NumberBase,
  arithmetic: NumberArithmetic | undefined,
  settings: TransformSettings,
  prefixMode: NumberPrefixMode = "none",
  groupDigits: NumberGroupDigits = "none",
  minWidth = 0,
): string | null {
  if (target === "roman") {
    const effective = arithmetic === undefined ? num : BigInt.asIntN(arithmetic, num);
    if (effective < 1n || effective > 3999n) {
      return null;
    }
    // js-roman-numerals@1.1.0 rejects 3999 with RangeError ("invalid range").
    if (effective === 3999n) {
      return "MMMCMXCIX";
    }
    return new RomanNumeral(Number(effective)).toString();
  }

  const raw = formatRadixBigInt(num, target, arithmetic, settings);
  if (prefixMode === "none" && groupDigits === "none" && minWidth <= 0) {
    return raw;
  }

  const isNegative = raw.startsWith("-");
  let body = isNegative ? raw.slice(1) : raw;

  // Pad to fixed bit width when prefix or digit grouping is requested for binary/hex/octal
  if (arithmetic !== undefined && target === "bin" && body.length < arithmetic) {
    body = body.padStart(arithmetic, "0");
  } else if (arithmetic !== undefined && target === "hex" && groupDigits !== "none") {
    const hexWidth = arithmetic / 4;
    if (body.length < hexWidth) {
      body = body.padStart(hexWidth, "0");
    }
  }

  // Apply explicit minimum width zero-padding without truncating wider values.
  if (minWidth > 0 && body.length < minWidth) {
    body = body.padStart(minWidth, "0");
  }

  if (groupDigits === "4" || groupDigits === "8") {
    body = groupDigitsFromRight(body, Number(groupDigits));
  }

  const prefix = prefixMode === "auto" ? (BASE_PREFIXES[target] ?? "") : "";
  return `${isNegative ? "-" : ""}${prefix}${body}`;
}

export function convertNumberBase(
  input: string,
  options: {
    fromBase: SourceNumberBase;
    toBase: NumberBase;
    arithmetic?: NumberArithmetic;
    prefix?: NumberPrefixMode;
    groupDigits?: NumberGroupDigits;
    minWidth?: number;
    settings: TransformSettings;
  },
): ExecutionResult {
  const { fromBase, toBase, arithmetic, prefix = "none", groupDigits = "none", minWidth = 0, settings } = options;
  if (!Number.isInteger(minWidth) || minWidth < 0) {
    throw new Error("Minimum Width must be a non-negative integer.");
  }
  const lines = splitLinesPreserveEmpty(input);
  const outputLines: string[] = [];
  let hasValid = false;
  let hasInvalid = false;

  for (const originalLine of lines) {
    const trimmed = originalLine.trim();
    if (trimmed.length === 0) {
      outputLines.push(originalLine);
      continue;
    }

    const effectiveFrom = fromBase === "auto" ? detectBase(trimmed) : fromBase;
    if (effectiveFrom === null) {
      hasInvalid = true;
      outputLines.push(originalLine);
      continue;
    }

    const parsed =
      effectiveFrom === "roman" ? parseRomanBigInt(trimmed) : parseRadixBigInt(trimmed, effectiveFrom, arithmetic);

    if (parsed === null) {
      hasInvalid = true;
      outputLines.push(originalLine);
      continue;
    }

    const formatted = formatBaseBigInt(parsed, toBase, arithmetic, settings, prefix, groupDigits, minWidth);
    if (formatted === null) {
      hasInvalid = true;
      outputLines.push(originalLine);
      continue;
    }

    outputLines.push(formatted);
    hasValid = true;
  }

  if (hasInvalid && !hasValid) {
    throw new Error("Failed to parse any lines as valid numbers for the selected base.");
  }

  return {
    output: joinLines(outputLines),
    warning: hasInvalid ? "Some lines could not be converted and were left unchanged." : undefined,
  };
}
