import { ExecutionResult, TransformSettings, joinLines, splitLinesPreserveEmpty } from "../../types";
import { NumberArithmetic, RadixBase, formatRadixBigInt, parseRadixBigInt } from "./shared";

export type AdjustBase = "decimal" | "hex";

const DECIMAL_TOKEN_REGEX = /(?:(?<=^|[\s,;:(=[{])-)?\d+/g;
const HEX_PREFIXED_TOKEN_REGEX = /(?:(?<=^|[\s,;:(=[{])-)?0x[0-9a-fA-F]+/gi;
const HEX_TOKEN_REGEX = /(?:(?<=^|[\s,;:(=[{])-)?(?<![a-zA-Z0-9_])[0-9a-fA-F]+(?![a-zA-Z0-9_=])/gi;

function parseOccurrence(raw: string | undefined): number | null {
  const trimmed = raw?.trim().toLowerCase() ?? "";
  if (trimmed === "" || trimmed === "all") {
    return null;
  }
  if (!/^\d+$/.test(trimmed)) {
    throw new Error('Occurrence must be "all" or a positive integer (1, 2, ...).');
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error('Occurrence must be "all" or a positive integer (1, 2, ...).');
  }
  return value;
}

function parseBound(raw: string | number | undefined, label: string): { numeric: number; bigInt: bigint } | null {
  if (raw === undefined || String(raw).trim() === "") {
    return null;
  }
  const str = String(raw).trim();
  const num = Number(str);
  if (!Number.isFinite(num)) {
    throw new Error(`${label} must be a valid finite number.`);
  }
  const bigInt = /^-?\d+$/.test(str)
    ? BigInt(str)
    : BigInt(label === "Minimum Value" ? Math.ceil(num) : Math.floor(num));
  return { numeric: num, bigInt };
}

export function adjustNumbers(
  input: string,
  options: {
    base: AdjustBase;
    increment: bigint;
    arithmetic?: NumberArithmetic;
    occurrence?: string;
    minValue?: string | number;
    maxValue?: string | number;
    settings: TransformSettings;
  },
): ExecutionResult {
  const { base, increment, arithmetic, occurrence, minValue, maxValue, settings } = options;
  if (increment === 0n) {
    throw new Error("Increment cannot be 0.");
  }

  const minBound = parseBound(minValue, "Minimum Value");
  const maxBound = parseBound(maxValue, "Maximum Value");
  if (minBound !== null && maxBound !== null && minBound.numeric > maxBound.numeric) {
    throw new Error("Minimum Value cannot be greater than Maximum Value.");
  }

  const isInRange = (value: bigint): boolean => {
    if (minBound !== null && value < minBound.bigInt) {
      return false;
    }
    if (maxBound !== null && value > maxBound.bigInt) {
      return false;
    }
    return true;
  };
  const hasRangeFilter = minBound !== null || maxBound !== null;

  const targetOccurrence = parseOccurrence(occurrence);
  const sourceBase: RadixBase = base === "hex" ? "hex" : "dec";

  if (targetOccurrence !== null) {
    const lines = splitLinesPreserveEmpty(input);
    let totalCount = 0;
    let replaced = false;
    let skippedOutOfRange = 0;

    const output = joinLines(
      lines.map((line) => {
        const regex =
          sourceBase === "hex"
            ? /\b0x[0-9a-f]+\b/i.test(line)
              ? new RegExp(HEX_PREFIXED_TOKEN_REGEX.source, "gi")
              : new RegExp(HEX_TOKEN_REGEX.source, "gi")
            : new RegExp(DECIMAL_TOKEN_REGEX.source, "g");
        let lineCount = 0;

        return line.replace(regex, (token) => {
          const hasHexPrefix = sourceBase === "hex" && /^-?0x/i.test(token);
          const parsed = parseRadixBigInt(token, sourceBase, arithmetic);
          if (parsed === null) {
            return token;
          }
          lineCount += 1;
          totalCount += 1;
          if (lineCount !== targetOccurrence) {
            return token;
          }
          if (!isInRange(parsed)) {
            skippedOutOfRange += 1;
            return token;
          }
          replaced = true;
          const formatted = formatRadixBigInt(parsed + increment, sourceBase, arithmetic, settings);
          if (hasHexPrefix) {
            const prefix = token.startsWith("-") ? "-0x" : "0x";
            return `${prefix}${formatted}`;
          }
          return formatted;
        });
      }),
    );

    if (!replaced) {
      if (skippedOutOfRange > 0) {
        return {
          output: input,
          message: `Skipped ${skippedOutOfRange} number${skippedOutOfRange === 1 ? "" : "s"} outside range.`,
        };
      }
      return {
        output: input,
        warning: `Occurrence ${targetOccurrence} not found in any line (${totalCount} number${totalCount === 1 ? "" : "s"} found); input left unchanged.`,
      };
    }
    return hasRangeFilter && skippedOutOfRange > 0
      ? { output, message: `Skipped ${skippedOutOfRange} number${skippedOutOfRange === 1 ? "" : "s"} outside range.` }
      : { output };
  }

  const lines = splitLinesPreserveEmpty(input);
  const outputLines: string[] = [];
  let hasValid = false;
  let hasInvalid = false;
  let adjustedCount = 0;
  let skippedOutOfRange = 0;

  for (const originalLine of lines) {
    const trimmed = originalLine.trim();
    if (trimmed.length === 0) {
      outputLines.push(originalLine);
      continue;
    }

    const parsed = parseRadixBigInt(trimmed, sourceBase, arithmetic);
    if (parsed === null) {
      hasInvalid = true;
      outputLines.push(originalLine);
      continue;
    }

    hasValid = true;
    if (!isInRange(parsed)) {
      skippedOutOfRange += 1;
      outputLines.push(originalLine);
      continue;
    }

    const formatted = formatRadixBigInt(parsed + increment, sourceBase, arithmetic, settings);
    outputLines.push(formatted);
    adjustedCount += 1;
  }

  if (hasInvalid && !hasValid) {
    throw new Error("Failed to parse any lines as numbers.");
  }

  return {
    output: joinLines(outputLines),
    message: hasRangeFilter
      ? `Adjusted ${adjustedCount} number${adjustedCount === 1 ? "" : "s"} (skipped ${skippedOutOfRange} outside range).`
      : undefined,
    warning: hasInvalid ? "Some lines could not be parsed as numbers and were left unchanged." : undefined,
  };
}
