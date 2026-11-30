import { randomBytes as cryptoRandomBytes } from "node:crypto";
import { PasswordGenerationError, RandomSourceError, type RandomInt } from "./generate";
import { compilePolicyModel, stepWeights, type PolicyConstraint } from "./policy-count";
import { log2 } from "./strength";
import { type RandomConfig } from "./types";
import { validateRandomConfig } from "./validate";

export type RandomBelow = (limit: bigint) => bigint;

const RANDOM_BELOW_ATTEMPTS = 64;

export function randomBelow(limit: bigint, randomBytes: (size: number) => Buffer = cryptoRandomBytes): bigint {
  if (limit <= 0n) {
    throw new RandomSourceError();
  }
  const width = Math.ceil(limit.toString(2).length / 8);
  const range = 1n << BigInt(width * 8);
  const residue = range % limit;
  const cutoff = residue === 0n ? range : range - residue;

  for (let attempt = 0; attempt < RANDOM_BELOW_ATTEMPTS; attempt += 1) {
    const bytes = randomBytes(width);
    if (!Buffer.isBuffer(bytes) || bytes.length !== width) {
      throw new RandomSourceError();
    }
    let draw = 0n;
    for (const byte of bytes) {
      if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
        throw new RandomSourceError();
      }
      draw = (draw << 8n) + BigInt(byte);
    }
    if (draw < cutoff) {
      return draw % limit;
    }
  }
  throw new RandomSourceError();
}

function chooseCount(weights: readonly { count: number; weight: bigint }[], drawBelow: RandomBelow): number {
  const total = weights.reduce((sum, option) => sum + option.weight, 0n);
  if (total <= 0n) {
    throw new PasswordGenerationError(0);
  }
  const draw = drawBelow(total);
  if (typeof draw !== "bigint" || draw < 0n || draw >= total) {
    throw new RandomSourceError();
  }
  let cursor = 0n;
  for (const option of weights) {
    cursor += option.weight;
    if (draw < cursor) {
      return option.count;
    }
  }
  throw new RandomSourceError();
}

function sampleFromModel(
  constraints: readonly PolicyConstraint[],
  model: ReturnType<typeof compilePolicyModel>,
  length: number,
  random: { randomInt: RandomInt; randomBelow: RandomBelow },
): string {
  const sizes = constraints.map((constraint) => constraint.characters.length);
  const minimums = constraints.map((constraint) => constraint.minimum);
  const counts: number[] = [];
  let remaining = length;
  for (let index = 0; index < constraints.length; index += 1) {
    const weights = stepWeights(sizes, minimums, model.suffix, model.binomials, index, remaining);
    const count = chooseCount(weights, random.randomBelow);
    counts.push(count);
    remaining -= count;
  }
  if (remaining !== 0) {
    throw new PasswordGenerationError(0);
  }

  const slots: number[] = [];
  counts.forEach((count, poolIndex) => {
    for (let index = 0; index < count; index += 1) {
      slots.push(poolIndex);
    }
  });
  for (let index = slots.length - 1; index > 0; index -= 1) {
    const draw = random.randomInt(index + 1);
    if (!Number.isInteger(draw) || draw < 0 || draw > index) {
      throw new RandomSourceError();
    }
    const current = slots[index];
    slots[index] = slots[draw] ?? current ?? 0;
    slots[draw] = current ?? 0;
  }

  let password = "";
  for (const poolIndex of slots) {
    const characters = constraints[poolIndex]?.characters ?? "";
    const draw = random.randomInt(characters.length);
    if (!Number.isInteger(draw) || draw < 0 || draw >= characters.length) {
      throw new RandomSourceError();
    }
    password += characters.charAt(draw);
  }
  return password;
}

export function createPolicySampler(
  config: RandomConfig,
  random: { randomInt: RandomInt; randomBelow: RandomBelow },
): { sample: () => string; bits: number; count: bigint } {
  const validated = validateRandomConfig(config);
  if (!validated.ok) {
    throw new PasswordGenerationError(0);
  }
  const model = compilePolicyModel(validated.config);
  if (model.count <= 0n) {
    throw new PasswordGenerationError(0);
  }
  return {
    count: model.count,
    bits: log2(model.count),
    sample: () => sampleFromModel(model.constraints, model, validated.config.length, random),
  };
}
