import { EFF_SHORT_WORDLIST_2 } from "./eff-short-wordlist-2";
import { type MemorableConfig, type MemorableSeparator } from "./types";
import { type RandomInt } from "./generate";

const WORD_LIST: readonly string[] = EFF_SHORT_WORDLIST_2;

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
  if (useFullWords || word.length <= 4) {
    return word;
  }
  return word.slice(0, 4);
}

export function memorableTokenPool(config: Pick<MemorableConfig, "useFullWords">): string[] {
  const seen = new Set<string>();
  const pool: string[] = [];
  for (const word of WORD_LIST) {
    const token = transformToken(word, config.useFullWords);
    if (seen.has(token)) {
      continue;
    }
    seen.add(token);
    pool.push(token);
  }
  return pool;
}

export function memorableSeparatorError(separator: string, useFullWords: boolean): string | undefined {
  const pool = memorableTokenPool({ useFullWords });
  if (separator === "digit") {
    return undefined;
  }
  if (separator === "") {
    return isPrefixFree(pool)
      ? undefined
      : "These words cannot be joined without a separator because the boundaries would be ambiguous.";
  }
  if (separator.length > 8) {
    return "Use at most 8 characters.";
  }
  if (
    [...separator].some((character) => {
      if (character === " ") {
        return false;
      }
      const code = character.charCodeAt(0);
      return code < 0x21 || code > 0x7e || /[A-Za-z]/.test(character);
    })
  ) {
    return "Use printable symbols, digits, or spaces. Letters are not allowed.";
  }
  if (pool.some((token) => token.includes(separator))) {
    return "This separator appears inside a word, so the passphrase boundaries would be ambiguous.";
  }
  return undefined;
}

export function memorableEntropyBits(config: MemorableConfig, poolSize: number): number {
  if (poolSize < 1 || config.wordCount < 1) {
    return 0;
  }
  const tokenBits = config.wordCount * Math.log2(poolSize);
  if (config.separator === "digit") {
    return tokenBits + (config.wordCount - 1) * Math.log2(10);
  }
  return tokenBits;
}

function capitalize(token: string): string {
  return `${token.slice(0, 1).toUpperCase()}${token.slice(1)}`;
}

export function generateMemorablePassword(config: MemorableConfig, randomInt: RandomInt): string {
  const pool = memorableTokenPool(config);
  if (pool.length === 0) {
    throw new Error("Could not generate a password.");
  }
  if (memorableSeparatorError(config.separator, config.useFullWords)) {
    throw new Error("Could not generate a password.");
  }

  const tokens: string[] = [];
  for (let index = 0; index < config.wordCount; index += 1) {
    const draw = randomInt(pool.length);
    if (!Number.isInteger(draw) || draw < 0 || draw >= pool.length) {
      throw new Error("The random source returned an unusable value.");
    }
    const token = pool[draw] ?? "";
    tokens.push(config.capitalize ? capitalize(token) : token);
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
