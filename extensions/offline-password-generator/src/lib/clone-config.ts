import {
  type MemorableConfig,
  type PasswordConfig,
  type PatternConfig,
  type PinConfig,
  type RandomConfig,
  type RecoveryConfig,
} from "./types";

export function cloneRandom(config: RandomConfig): RandomConfig {
  return {
    length: config.length,
    uppercase: config.uppercase,
    lowercase: config.lowercase,
    numbers: config.numbers,
    symbols: config.symbols,
    customSymbols: config.customSymbols,
    excludeAmbiguous: config.excludeAmbiguous,
    excludedCharacters: config.excludedCharacters,
    policy: { ...config.policy },
  };
}

export function cloneMemorable(config: MemorableConfig): MemorableConfig {
  return { ...config };
}

export function clonePin(config: PinConfig): PinConfig {
  return { ...config };
}

export function clonePattern(config: PatternConfig): PatternConfig {
  return { ...config };
}

export function cloneRecovery(config: RecoveryConfig): RecoveryConfig {
  return { ...config };
}

export function clonePasswordConfig(config: PasswordConfig): PasswordConfig {
  return {
    type: config.type,
    random: cloneRandom(config.random),
    memorable: cloneMemorable(config.memorable),
    pin: clonePin(config.pin),
    pattern: clonePattern(config.pattern),
    recovery: cloneRecovery(config.recovery),
  };
}
