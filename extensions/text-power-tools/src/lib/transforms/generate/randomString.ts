import { randomInt } from "node:crypto";
import { MAX_RANDOM_STRING_LENGTH, normalizeCount } from "../../params";
import { TransformSettings, joinLines } from "../../types";

const HEX_LOWER = "0123456789abcdef";
const HEX_UPPER = "0123456789ABCDEF";

export const PASSWORD_CHAR_GROUPS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{}:;,.?",
} as const;

export const CHAR_TABLES = {
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  letters: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
  alphanumeric: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
  ascii: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!\"#$%&'()*+,-./:;<=>?@[]^_`{|}~",
  decimal: "0123456789",
  password:
    PASSWORD_CHAR_GROUPS.lower +
    PASSWORD_CHAR_GROUPS.upper +
    PASSWORD_CHAR_GROUPS.digits +
    PASSWORD_CHAR_GROUPS.symbols,
} as const;

export function getHexCharTable(settings: TransformSettings): string {
  return settings.insertUppercaseHexNumbers ? HEX_UPPER : HEX_LOWER;
}

export function generatePasswordWords(
  minLength: number,
  maxLength: number,
  count: number,
  excluded: ReadonlySet<string> = new Set(),
): string {
  const activeGroups = Object.values(PASSWORD_CHAR_GROUPS)
    .map((group) => Array.from(group).filter((ch) => !excluded.has(ch)))
    .filter((group) => group.length > 0);
  const allChars = activeGroups.flat();
  if (allChars.length === 0) {
    throw new Error("Exclusions remove every available character.");
  }
  if (!Number.isInteger(minLength) || !Number.isInteger(maxLength) || minLength < 1) {
    throw new Error("Minimum and maximum length must be positive integers.");
  }
  if (maxLength < minLength) {
    throw new Error("Maximum length cannot be lower than minimum length.");
  }
  if (maxLength > MAX_RANDOM_STRING_LENGTH) {
    throw new Error(`Length cannot exceed ${MAX_RANDOM_STRING_LENGTH}.`);
  }
  const n = normalizeCount(count);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const len = maxLength === minLength ? minLength : randomInt(minLength, maxLength + 1);
    const chars: string[] = [];
    if (len >= activeGroups.length) {
      for (const group of activeGroups) {
        chars.push(group[randomInt(0, group.length)]);
      }
    }
    while (chars.length < len) {
      chars.push(allChars[randomInt(0, allChars.length)]);
    }
    for (let j = chars.length - 1; j > 0; j--) {
      const k = randomInt(0, j + 1);
      const tmp = chars[j];
      chars[j] = chars[k];
      chars[k] = tmp;
    }
    out.push(chars.join(""));
  }
  return joinLines(out);
}

export function generateRandomCharWords(table: string, minLength: number, maxLength: number, count: number): string {
  const chars = Array.from(table);
  if (chars.length === 0) {
    throw new Error("Character table cannot be empty.");
  }
  if (!Number.isInteger(minLength) || !Number.isInteger(maxLength) || minLength < 1) {
    throw new Error("Minimum and maximum length must be positive integers.");
  }
  if (maxLength < minLength) {
    throw new Error("Maximum length cannot be lower than minimum length.");
  }
  if (maxLength > MAX_RANDOM_STRING_LENGTH) {
    throw new Error(`Length cannot exceed ${MAX_RANDOM_STRING_LENGTH}.`);
  }
  const n = normalizeCount(count);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const len = maxLength === minLength ? minLength : randomInt(minLength, maxLength + 1);
    const word = Array.from({ length: len }, () => chars[randomInt(0, chars.length)]).join("");
    out.push(word);
  }
  return joinLines(out);
}
