import { AMBIGUOUS_CHARACTERS, type RandomConfig } from "./types";

export const UPPERCASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const LOWERCASE = "abcdefghijklmnopqrstuvwxyz";
export const NUMBERS = "0123456789";

export type CharacterPools = {
  uppercase: string;
  lowercase: string;
  numbers: string;
  symbols: string;
  alphabet: string;
  enabled: readonly string[];
};

function removalSet(config: RandomConfig): Set<string> {
  const removed = new Set<string>();
  if (config.excludeAmbiguous) {
    for (const character of AMBIGUOUS_CHARACTERS) {
      removed.add(character);
    }
  }
  for (const character of config.excludedCharacters) {
    removed.add(character);
  }
  return removed;
}

function filterCharacters(source: string, removed: Set<string>): string {
  let result = "";
  const seen = new Set<string>();
  for (const character of source) {
    if (removed.has(character) || seen.has(character)) {
      continue;
    }
    seen.add(character);
    result += character;
  }
  return result;
}

export function poolAfterExclusions(
  source: string,
  options: { excludeAmbiguous: boolean; excludedCharacters: string },
): string {
  const removed = new Set<string>();
  if (options.excludeAmbiguous) {
    for (const character of AMBIGUOUS_CHARACTERS) {
      removed.add(character);
    }
  }
  for (const character of options.excludedCharacters) {
    removed.add(character);
  }
  return filterCharacters(source, removed);
}

export function buildPools(config: RandomConfig): CharacterPools {
  const removed = removalSet(config);
  const uppercase = config.uppercase ? filterCharacters(UPPERCASE, removed) : "";
  const lowercase = config.lowercase ? filterCharacters(LOWERCASE, removed) : "";
  const numbers = config.numbers ? filterCharacters(NUMBERS, removed) : "";
  const symbols = config.symbols ? filterCharacters(config.customSymbols, removed) : "";
  const enabled = [uppercase, lowercase, numbers, symbols].filter((pool) => pool.length > 0);

  return {
    uppercase,
    lowercase,
    numbers,
    symbols,
    alphabet: enabled.join(""),
    enabled,
  };
}
