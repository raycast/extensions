import { randomInt as cryptoRandomInt } from "node:crypto";
import { generatePassword, type RandomInt } from "./generate";
import { generateMemorablePassword, memorableEntropyBits, memorableTokenPool } from "./memorable";
import { assertNever, isPasswordType } from "./modes";
import { generatePatternPassword, patternEntropyBits } from "./pattern";
import { generatePin, effectiveDigits, pinEntropyBits } from "./pin";
import { usesLegacySampler } from "./policy";
import { createPolicySampler, randomBelow } from "./policy-sample";
import { estimateStrength, strengthLabel } from "./strength";
import { type PasswordConfig, type PasswordResult, type PasswordType, type StrengthLabel } from "./types";
import { validateConfig } from "./validate";

export type PreparedGeneration = {
  type: PasswordType;
  entropyBits: number;
  strength: StrengthLabel;
  sample: () => string;
};

export function prepareGeneration(
  config: PasswordConfig,
  randomInt: RandomInt = (max) => cryptoRandomInt(max),
): PreparedGeneration {
  const validated = validateConfig(config);
  if (!validated.ok || !isPasswordType(validated.config.type)) {
    throw new Error("Could not generate a password.");
  }

  switch (validated.config.type) {
    case "memorable": {
      const memorable = validated.config.memorable;
      const entropyBits = memorableEntropyBits(memorable, memorableTokenPool(memorable).length);
      return {
        type: "memorable",
        entropyBits,
        strength: strengthLabel(entropyBits),
        sample: () => generateMemorablePassword(memorable, randomInt),
      };
    }
    case "pin": {
      const pool = effectiveDigits(validated.config.pin.allowedDigits, validated.config.pin.excludedDigits);
      const entropyBits = pinEntropyBits(pool.length, validated.config.pin.length, validated.config.pin.noRepeat);
      return {
        type: "pin",
        entropyBits,
        strength: strengthLabel(entropyBits),
        sample: () => generatePin(validated.config.pin, randomInt),
      };
    }
    case "pattern": {
      const entropyBits = patternEntropyBits(validated.config.pattern);
      return {
        type: "pattern",
        entropyBits,
        strength: strengthLabel(entropyBits),
        sample: () => generatePatternPassword(validated.config.pattern, randomInt),
      };
    }
    case "random": {
      const randomConfig = validated.config.random;
      if (usesLegacySampler(randomConfig)) {
        const estimate = estimateStrength(randomConfig);
        return {
          type: "random",
          entropyBits: estimate.bits,
          strength: estimate.label,
          sample: () => generatePassword(randomConfig, { randomInt }),
        };
      }
      const sampler = createPolicySampler(randomConfig, { randomInt, randomBelow });
      return {
        type: "random",
        entropyBits: sampler.bits,
        strength: strengthLabel(sampler.bits),
        sample: sampler.sample,
      };
    }
    default:
      return assertNever(validated.config.type);
  }
}

export function generationFacts(
  config: PasswordConfig,
): { type: PasswordType; entropyBits: number; strength: StrengthLabel } | null {
  try {
    const prepared = prepareGeneration(config);
    return { type: prepared.type, entropyBits: prepared.entropyBits, strength: prepared.strength };
  } catch {
    return null;
  }
}

export function createPasswordResult(
  config: PasswordConfig,
  randomInt: RandomInt = (max) => cryptoRandomInt(max),
): PasswordResult {
  const prepared = prepareGeneration(config, randomInt);
  const password = prepared.sample();
  return {
    password,
    type: prepared.type,
    entropyBits: prepared.entropyBits,
    strength: prepared.strength,
    length: password.length,
  };
}
