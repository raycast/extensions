import { LOWERCASE, NUMBERS, UPPERCASE, poolAfterExclusions } from "./charset";
import { type RandomInt } from "./generate";
import { parsePatternTemplate, type PatternSlot } from "./pattern-parser";
import { type PatternConfig } from "./types";

export const PATTERN_PRESETS = [
  { id: "groups", title: "Groups", template: "AA-9999-aa-**" },
  { id: "numeric", title: "Numeric Groups", template: "AAAA-999999" },
  { id: "compact", title: "Compact", template: "aaAA99**" },
  { id: "alphanumeric", title: "Alphanumeric Groups", template: "AAAA-9999-aaaa" },
] as const;

export const PATTERN_REFERENCE =
  "A uppercase, a lowercase, 9 digit, * symbol, # letter or digit. \\ keeps the next character as written. Other characters stay fixed and add no entropy.";

export type PatternAlphabet = {
  upper: string;
  lower: string;
  digit: string;
  symbol: string;
  alnum: string;
};

export function patternPresetTitle(template: string): string {
  return PATTERN_PRESETS.find((preset) => preset.template === template)?.title ?? "Custom";
}

export function patternAlphabets(
  config: Pick<PatternConfig, "customSymbols" | "excludeAmbiguous" | "excludedCharacters">,
): PatternAlphabet {
  const options = { excludeAmbiguous: config.excludeAmbiguous, excludedCharacters: config.excludedCharacters };
  const upper = poolAfterExclusions(UPPERCASE, options);
  const lower = poolAfterExclusions(LOWERCASE, options);
  const digit = poolAfterExclusions(NUMBERS, options);
  const symbol = poolAfterExclusions(config.customSymbols, options);
  const seen = new Set<string>();
  let alnum = "";
  for (const character of `${upper}${lower}${digit}`) {
    if (seen.has(character)) {
      continue;
    }
    seen.add(character);
    alnum += character;
  }
  return { upper, lower, digit, symbol, alnum };
}

function poolFor(slot: PatternSlot, alphabets: PatternAlphabet): string {
  switch (slot.kind) {
    case "literal":
      return "";
    case "upper":
      return alphabets.upper;
    case "lower":
      return alphabets.lower;
    case "digit":
      return alphabets.digit;
    case "symbol":
      return alphabets.symbol;
    case "alnum":
      return alphabets.alnum;
    default: {
      const unexpected: never = slot;
      return unexpected;
    }
  }
}

export function patternPoolError(config: PatternConfig): string | undefined {
  const parsed = parsePatternTemplate(config.template);
  if (!parsed.ok) {
    return parsed.message;
  }
  const alphabets = patternAlphabets(config);
  for (const slot of parsed.pattern.slots) {
    if (slot.kind !== "literal" && poolFor(slot, alphabets).length === 0) {
      return "These exclusions remove every character for a placeholder in the template.";
    }
  }
  return undefined;
}

export function patternEntropyBits(config: PatternConfig): number {
  const parsed = parsePatternTemplate(config.template);
  if (!parsed.ok) {
    return 0;
  }
  const alphabets = patternAlphabets(config);
  let bits = 0;
  for (const slot of parsed.pattern.slots) {
    if (slot.kind === "literal") {
      continue;
    }
    const pool = poolFor(slot, alphabets);
    if (pool.length === 0) {
      return 0;
    }
    bits += Math.log2(pool.length);
  }
  return bits;
}

export function patternLengths(config: PatternConfig): { codePoints: number; utf16Units: number } | null {
  const parsed = parsePatternTemplate(config.template);
  if (!parsed.ok) {
    return null;
  }
  return { codePoints: parsed.pattern.codePoints, utf16Units: parsed.pattern.utf16Units };
}

export function generatePatternPassword(config: PatternConfig, randomInt: RandomInt): string {
  const parsed = parsePatternTemplate(config.template);
  if (!parsed.ok) {
    throw new Error("Could not generate a password.");
  }
  const alphabets = patternAlphabets(config);
  let password = "";
  for (const slot of parsed.pattern.slots) {
    if (slot.kind === "literal") {
      password += slot.value;
      continue;
    }
    const pool = poolFor(slot, alphabets);
    if (pool.length === 0) {
      throw new Error("Could not generate a password.");
    }
    const draw = randomInt(pool.length);
    if (!Number.isInteger(draw) || draw < 0 || draw >= pool.length) {
      throw new Error("The random source returned an unusable value.");
    }
    password += pool[draw] ?? "";
  }
  return password;
}
