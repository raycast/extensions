import { type RandomInt } from "./generate";
import { type PinConfig } from "./types";

export function pinEntropyBits(length: number): number {
  if (!Number.isInteger(length) || length < 1) {
    return 0;
  }
  return length * Math.log2(10);
}

export function generatePin(config: PinConfig, randomInt: RandomInt): string {
  let pin = "";
  for (let index = 0; index < config.length; index += 1) {
    const digit = randomInt(10);
    if (!Number.isInteger(digit) || digit < 0 || digit > 9) {
      throw new Error("The random source returned an unusable value.");
    }
    pin += String(digit);
  }
  return pin;
}

export const PIN_GUIDANCE = "A PIN is short. Use one only where the service limits the number of guesses.";
