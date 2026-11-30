import { type MemorableConfig, type PasswordConfig, type PinConfig, type RandomConfig } from "./types";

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

export function clonePasswordConfig(config: PasswordConfig): PasswordConfig {
  return {
    type: config.type,
    random: cloneRandom(config.random),
    memorable: { ...config.memorable },
    pin: { ...config.pin },
  };
}

export function cloneMemorable(config: MemorableConfig): MemorableConfig {
  return { ...config };
}

export function clonePin(config: PinConfig): PinConfig {
  return { ...config };
}
