import { randomInt as cryptoRandomInt } from "node:crypto";
import { buildPools } from "./charset";
import { usesLegacySampler } from "./policy";
import { MAX_GENERATION_ATTEMPTS, type RandomConfig } from "./types";
import { validateRandomConfig } from "./validate";

export class PasswordGenerationError extends Error {
  readonly attempts: number;

  constructor(attempts: number) {
    super("Could not generate a password.");
    this.name = "PasswordGenerationError";
    this.attempts = attempts;
  }
}

export class RandomSourceError extends Error {
  constructor() {
    super("The random source returned an unusable value.");
    this.name = "RandomSourceError";
  }
}

export type RandomInt = (max: number) => number;

export type GenerateOptions = {
  randomInt?: RandomInt;
  maxAttempts?: number;
};

function defaultRandomInt(max: number): number {
  return cryptoRandomInt(max);
}

export function generatePassword(config: RandomConfig, options: GenerateOptions = {}): string {
  const validated = validateRandomConfig(config);
  if (!validated.ok || !usesLegacySampler(validated.config)) {
    throw new PasswordGenerationError(0);
  }

  const pools = buildPools(validated.config);
  const alphabet = pools.alphabet;
  const randomInt = options.randomInt ?? defaultRandomInt;
  const maxAttempts = options.maxAttempts ?? MAX_GENERATION_ATTEMPTS;

  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || alphabet.length === 0 || pools.enabled.length === 0) {
    throw new PasswordGenerationError(0);
  }

  const membership = new Map<string, number>();
  pools.enabled.forEach((pool, poolIndex) => {
    for (const character of pool) {
      membership.set(character, poolIndex);
    }
  });

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const required = new Array<boolean>(pools.enabled.length).fill(false);
    let password = "";

    for (let index = 0; index < validated.config.length; index += 1) {
      const draw = randomInt(alphabet.length);
      if (!Number.isInteger(draw) || draw < 0 || draw >= alphabet.length) {
        throw new RandomSourceError();
      }
      const character = alphabet.charAt(draw);
      password += character;
      const poolIndex = membership.get(character);
      if (poolIndex !== undefined) {
        required[poolIndex] = true;
      }
    }

    if (required.every(Boolean)) {
      return password;
    }
  }

  throw new PasswordGenerationError(maxAttempts);
}
