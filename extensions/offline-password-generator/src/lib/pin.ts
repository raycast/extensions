import { type RandomInt } from "./generate";
import { type PinConfig } from "./types";

export const PIN_GUIDANCE = "A PIN is short. Use one only where the service limits the number of guesses.";
export const PIN_ZERO_ENTROPY = "This PIN has no randomness because only one digit is available.";

export function canonicalDigits(value: string): string | null {
  const digits = new Set<string>();
  for (const character of value) {
    if (!/^[0-9]$/u.test(character)) {
      return null;
    }
    digits.add(character);
  }
  return [...digits].sort().join("");
}

export function effectiveDigits(allowedDigits: string, excludedDigits: string): string {
  const excluded = new Set(excludedDigits);
  return [...allowedDigits].filter((digit) => !excluded.has(digit)).join("");
}

export function pinOutputSpace(poolSize: number, length: number, noRepeat: boolean): bigint {
  if (!Number.isInteger(poolSize) || !Number.isInteger(length) || poolSize < 1 || length < 1) {
    return 0n;
  }
  if (noRepeat && length > poolSize) {
    return 0n;
  }
  if (!noRepeat) {
    return BigInt(poolSize) ** BigInt(length);
  }
  let space = 1n;
  for (let index = 0; index < length; index += 1) {
    space *= BigInt(poolSize - index);
  }
  return space;
}

export function pinEntropyBits(poolSize: number, length: number, noRepeat: boolean): number {
  if (poolSize < 1 || length < 1 || (noRepeat && length > poolSize)) {
    return 0;
  }
  if (!noRepeat) {
    return length * Math.log2(poolSize);
  }
  let bits = 0;
  for (let index = 0; index < length; index += 1) {
    bits += Math.log2(poolSize - index);
  }
  return bits;
}

export function generatePin(config: PinConfig, randomInt: RandomInt): string {
  const pool = effectiveDigits(config.allowedDigits, config.excludedDigits);
  if (pool.length === 0 || (config.noRepeat && config.length > pool.length)) {
    throw new Error("Could not generate a password.");
  }
  if (!config.noRepeat) {
    let pin = "";
    for (let index = 0; index < config.length; index += 1) {
      const draw = randomInt(pool.length);
      if (!Number.isInteger(draw) || draw < 0 || draw >= pool.length) {
        throw new Error("The random source returned an unusable value.");
      }
      pin += pool[draw] ?? "";
    }
    return pin;
  }
  const items = [...pool];
  for (let index = 0; index < config.length; index += 1) {
    const span = items.length - index;
    const draw = randomInt(span);
    if (!Number.isInteger(draw) || draw < 0 || draw >= span) {
      throw new Error("The random source returned an unusable value.");
    }
    const swap = index + draw;
    const current = items[index] ?? "";
    items[index] = items[swap] ?? "";
    items[swap] = current;
  }
  return items.slice(0, config.length).join("");
}
