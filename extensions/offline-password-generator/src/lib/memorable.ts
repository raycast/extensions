import { type RandomInt } from "./generate";
import { type Capitalization, type MemorableConfig, type MemorableSeparator } from "./types";
import { loadWordList } from "./wordlist";

export function isPrefixFree(tokens: readonly string[]): boolean {
  const ordered = [...tokens].sort();
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1] ?? "";
    const current = ordered[index] ?? "";
    if (previous.length > 0 && current.startsWith(previous)) {
      return false;
    }
  }
  return ordered.every((token) => token.length > 0);
}

export function transformToken(word: string, useFullWords: boolean): string {
  const points = [...word];
  if (useFullWords || points.length <= 4) {
    return word;
  }
  return points.slice(0, 4).join("");
}

export function applyCapitalization(token: string, capitalization: Capitalization): string {
  const points = [...token];
  if (capitalization === "lower" || points.length === 0) {
    return token;
  }
  if (capitalization === "upper") {
    return points.map((character) => character.toLocaleUpperCase("en-US")).join("");
  }
  const [first, ...rest] = points;
  return `${(first ?? "").toLocaleUpperCase("en-US")}${rest.join("")}`;
}

export function memorableTokenPool(config: MemorableConfig): string[] {
  const words = loadWordList(config.wordListId);
  if (!words) {
    return [];
  }
  const seen = new Set<string>();
  const pool: string[] = [];
  for (const word of words) {
    const sourceLength = [...word].length;
    if (sourceLength < config.minWordLength || sourceLength > config.maxWordLength) {
      continue;
    }
    const token = applyCapitalization(transformToken(word, config.useFullWords), config.capitalization);
    if (token.length === 0 || seen.has(token)) {
      continue;
    }
    seen.add(token);
    pool.push(token);
  }
  return pool;
}

export function memorableSeparatorError(
  config: Pick<
    MemorableConfig,
    "separator" | "useFullWords" | "capitalization" | "minWordLength" | "maxWordLength" | "wordListId"
  >,
): string | undefined {
  if (!loadWordList(config.wordListId)) {
    return "This word list is not installed.";
  }
  if (config.minWordLength > config.maxWordLength) {
    return "The minimum word length cannot be greater than the maximum.";
  }
  const pool = memorableTokenPool({ ...config, wordCount: 3 });
  if (pool.length === 0) {
    return "No words match these lengths.";
  }
  const separator = config.separator;
  if (separator === "digit") {
    if (pool.some((token) => [...token].some((character) => character >= "0" && character <= "9"))) {
      return "A random digit cannot separate these words because a word already contains a digit.";
    }
    return undefined;
  }
  if (separator === "") {
    return isPrefixFree(pool)
      ? undefined
      : "These words cannot be joined without a separator because the boundaries would be ambiguous.";
  }
  if ([...separator].length > 8) {
    return "Use at most 8 characters.";
  }
  if (
    [...separator].some((character) => {
      if (character === " ") {
        return false;
      }
      const code = character.codePointAt(0) ?? 0;
      return code < 0x21 || code > 0x7e || /[A-Za-z]/u.test(character);
    })
  ) {
    return "Use printable symbols, digits, or spaces. Letters are not allowed.";
  }
  if (pool.some((token) => token.includes(separator))) {
    return "This separator appears inside a word, so the passphrase boundaries would be ambiguous.";
  }
  return undefined;
}

export function memorableEntropyBits(config: MemorableConfig, poolSize = memorableTokenPool(config).length): number {
  if (poolSize < 1 || config.wordCount < 1) {
    return 0;
  }
  const tokenBits = config.wordCount * Math.log2(poolSize);
  if (config.separator === "digit") {
    return tokenBits + (config.wordCount - 1) * Math.log2(10);
  }
  return tokenBits;
}

export function generateMemorablePassword(config: MemorableConfig, randomInt: RandomInt): string {
  if (memorableSeparatorError(config)) {
    throw new Error("Could not generate a password.");
  }
  const pool = memorableTokenPool(config);
  if (pool.length === 0) {
    throw new Error("Could not generate a password.");
  }
  const tokens: string[] = [];
  for (let index = 0; index < config.wordCount; index += 1) {
    const draw = randomInt(pool.length);
    if (!Number.isInteger(draw) || draw < 0 || draw >= pool.length) {
      throw new Error("The random source returned an unusable value.");
    }
    tokens.push(pool[draw] ?? "");
  }
  return joinTokens(tokens, config.separator, randomInt);
}

function joinTokens(tokens: readonly string[], separator: MemorableSeparator, randomInt: RandomInt): string {
  if (separator !== "digit") {
    return tokens.join(separator);
  }
  let password = tokens[0] ?? "";
  for (let index = 1; index < tokens.length; index += 1) {
    const digit = randomInt(10);
    if (!Number.isInteger(digit) || digit < 0 || digit > 9) {
      throw new Error("The random source returned an unusable value.");
    }
    password += `${digit}${tokens[index] ?? ""}`;
  }
  return password;
}
