export const MAX_GENERATED_COUNT = 1000;
export const MAX_LOREM_COUNT = 100;
export const MAX_RANDOM_STRING_LENGTH = 10_000;
export const MAX_PAD_LENGTH = 100_000;
export const MAX_OUTPUT_CHARS = 50_000_000;

const DECIMAL_INTEGER_REGEX = /^-?\d+$/;
const HEX_INTEGER_REGEX = /^(-)?(?:0x)?([0-9a-f]+)$/i;

export function parseIntParam(raw: string | undefined, fallback: number, label: string): number {
  const trimmed = raw?.trim() ?? "";
  if (trimmed === "") {
    return fallback;
  }
  if (!DECIMAL_INTEGER_REGEX.test(trimmed)) {
    throw new Error(`${label} must be a valid integer.`);
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a valid integer.`);
  }
  return value;
}

export function normalizeCount(count: number, max = MAX_GENERATED_COUNT): number {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error("Count must be a positive integer.");
  }
  if (count > max) {
    throw new Error(`Count cannot exceed ${max}.`);
  }
  return count;
}

export function parseCount(raw: string | undefined, fallback = 5, max = MAX_GENERATED_COUNT): number {
  const count = parseIntParam(raw, fallback, "Count");
  return normalizeCount(count, max);
}

export function parseStrictDecimalBigInt(raw: string | undefined, fallback: string, label: string): bigint {
  const trimmed = raw?.trim() ?? "";
  const text = trimmed === "" ? fallback : trimmed;
  if (!DECIMAL_INTEGER_REGEX.test(text)) {
    throw new Error(`${label} must be a valid integer.`);
  }
  return BigInt(text);
}

export function parseStrictHexBigInt(raw: string | undefined, fallback: string, label: string): bigint {
  const trimmed = raw?.trim() ?? "";
  const text = trimmed === "" ? fallback : trimmed;
  const match = HEX_INTEGER_REGEX.exec(text);
  if (!match) {
    throw new Error(`${label} must be a valid hexadecimal integer.`);
  }
  const sign = match[1];
  const digits = match[2];
  return sign ? -BigInt(`0x${digits}`) : BigInt(`0x${digits}`);
}

export function parseStrictFiniteNumber(raw: string | undefined, fallback: number, label: string): number {
  const trimmed = raw?.trim() ?? "";
  if (trimmed === "") {
    return fallback;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    throw new Error(`${label} must be a valid number.`);
  }
  return value;
}
