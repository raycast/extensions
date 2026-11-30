import { defaultPolicyFor } from "./policy";
import { validateConfig } from "./validate";
import {
  DEFAULT_LENGTH,
  DEFAULT_PIN_LENGTH,
  DEFAULT_SYMBOLS,
  DEFAULT_WORD_COUNT,
  type PasswordConfig,
  type PasswordDraft,
  type PinConfig,
  type RandomConfig,
  type MemorableConfig,
} from "./types";

export function createDefaultRandom(): RandomConfig {
  const flags = {
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
  };
  return {
    length: DEFAULT_LENGTH,
    ...flags,
    customSymbols: DEFAULT_SYMBOLS,
    excludeAmbiguous: false,
    excludedCharacters: "",
    policy: defaultPolicyFor(flags),
  };
}

export function createDefaultMemorable(): MemorableConfig {
  return {
    wordCount: DEFAULT_WORD_COUNT,
    capitalize: true,
    useFullWords: true,
    separator: ".",
  };
}

export function createDefaultPin(): PinConfig {
  return { length: DEFAULT_PIN_LENGTH };
}

export function createDefaultConfig(): PasswordConfig {
  return {
    type: "random",
    random: createDefaultRandom(),
    memorable: createDefaultMemorable(),
    pin: createDefaultPin(),
  };
}

export function toDraft(config: PasswordConfig): PasswordDraft {
  const { policy, length, ...random } = config.random;
  return {
    type: config.type,
    random: {
      ...random,
      length: String(length),
      minimumLength: String(policy.minimumLength),
      maximumLength: String(policy.maximumLength),
      minimumUppercase: String(policy.minimumUppercase),
      minimumLowercase: String(policy.minimumLowercase),
      minimumDigits: String(policy.minimumDigits),
      minimumSymbols: String(policy.minimumSymbols),
    },
    memorable: { ...config.memorable, wordCount: String(config.memorable.wordCount) },
    pin: { length: String(config.pin.length) },
  };
}

export function stepSize(config: PasswordConfig, direction: -1 | 1): PasswordConfig | null {
  let next: PasswordConfig | null = null;
  if (config.type === "random") {
    const length = config.random.length + direction;
    if (length < 4 || length > 128) {
      return null;
    }
    next = { ...config, random: { ...config.random, length } };
  } else if (config.type === "memorable") {
    const wordCount = config.memorable.wordCount + direction;
    if (wordCount < 3 || wordCount > 8) {
      return null;
    }
    next = { ...config, memorable: { ...config.memorable, wordCount } };
  } else {
    const length = config.pin.length + direction;
    if (length < 4 || length > 12) {
      return null;
    }
    next = { ...config, pin: { length } };
  }
  return validateConfig(next).ok ? next : null;
}
