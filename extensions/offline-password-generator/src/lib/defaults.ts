import { assertNever, isGeneratorMode } from "./modes";
import { defaultPolicyFor } from "./policy";
import { validateConfig } from "./validate";
import {
  DEFAULT_LENGTH,
  DEFAULT_MAX_WORD_LENGTH,
  DEFAULT_MIN_WORD_LENGTH,
  DEFAULT_PATTERN_TEMPLATE,
  DEFAULT_PIN_DIGITS,
  DEFAULT_PIN_LENGTH,
  DEFAULT_RECOVERY_COUNT,
  DEFAULT_RECOVERY_GROUP_LENGTH,
  DEFAULT_RECOVERY_GROUPS,
  DEFAULT_SYMBOLS,
  DEFAULT_WORD_COUNT,
  DEFAULT_WORD_LIST_ID,
  type PasswordConfig,
  type PasswordDraft,
  type PinConfig,
  type RandomConfig,
  type MemorableConfig,
  type PatternConfig,
  type RecoveryConfig,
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
    capitalization: "first",
    useFullWords: true,
    separator: ".",
    minWordLength: DEFAULT_MIN_WORD_LENGTH,
    maxWordLength: DEFAULT_MAX_WORD_LENGTH,
    wordListId: DEFAULT_WORD_LIST_ID,
  };
}

export function createDefaultPin(): PinConfig {
  return {
    length: DEFAULT_PIN_LENGTH,
    allowedDigits: DEFAULT_PIN_DIGITS,
    excludedDigits: "",
    noRepeat: false,
  };
}

export function createDefaultPattern(): PatternConfig {
  return {
    template: DEFAULT_PATTERN_TEMPLATE,
    customSymbols: DEFAULT_SYMBOLS,
    excludeAmbiguous: false,
    excludedCharacters: "",
  };
}

export function createDefaultRecovery(): RecoveryConfig {
  return {
    count: DEFAULT_RECOVERY_COUNT,
    groups: DEFAULT_RECOVERY_GROUPS,
    groupLength: DEFAULT_RECOVERY_GROUP_LENGTH,
    uppercase: true,
    lowercase: false,
    digits: true,
    excludeAmbiguous: true,
    separator: "-",
    unique: true,
  };
}

export function createDefaultConfig(): PasswordConfig {
  return {
    type: "random",
    random: createDefaultRandom(),
    memorable: createDefaultMemorable(),
    pin: createDefaultPin(),
    pattern: createDefaultPattern(),
    recovery: createDefaultRecovery(),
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
    memorable: {
      ...config.memorable,
      wordCount: String(config.memorable.wordCount),
      minWordLength: String(config.memorable.minWordLength),
      maxWordLength: String(config.memorable.maxWordLength),
    },
    pin: {
      ...config.pin,
      length: String(config.pin.length),
    },
    pattern: { ...config.pattern },
    recovery: {
      ...config.recovery,
      count: String(config.recovery.count),
      groups: String(config.recovery.groups),
      groupLength: String(config.recovery.groupLength),
    },
  };
}

export function stepSize(config: PasswordConfig, direction: -1 | 1): PasswordConfig | null {
  if (!isGeneratorMode(config.type)) {
    return null;
  }
  let next: PasswordConfig | null = null;
  switch (config.type) {
    case "random": {
      const length = config.random.length + direction;
      if (length < 4 || length > 128) {
        return null;
      }
      next = { ...config, random: { ...config.random, length } };
      break;
    }
    case "memorable": {
      const wordCount = config.memorable.wordCount + direction;
      if (wordCount < 3 || wordCount > 8) {
        return null;
      }
      next = { ...config, memorable: { ...config.memorable, wordCount } };
      break;
    }
    case "pin": {
      const length = config.pin.length + direction;
      if (length < 4 || length > 12) {
        return null;
      }
      next = { ...config, pin: { ...config.pin, length } };
      break;
    }
    case "pattern":
    case "recovery":
      return null;
    default:
      return assertNever(config.type);
  }
  return next && validateConfig(next).ok ? next : null;
}
