import { compilePolicyModel } from "./policy-count";
import { type RandomConfig, type StrengthLabel } from "./types";
import { validateRandomConfig } from "./validate";

export type { StrengthLabel };

export type StrengthEstimate = {
  bits: number;
  label: StrengthLabel;
  poolSize: number;
  count: bigint;
};

export function countValidPasswords(poolSizes: readonly number[], length: number): bigint {
  if (!Number.isInteger(length) || length < 1 || poolSizes.length === 0 || poolSizes.some((size) => size < 1)) {
    return 0n;
  }

  const sizes = poolSizes.map((size) => BigInt(size));
  const total = sizes.reduce((sum, size) => sum + size, 0n);
  const subsets = 1 << sizes.length;
  let count = 0n;

  for (let mask = 0; mask < subsets; mask += 1) {
    let removed = 0n;
    let bits = 0;
    for (let index = 0; index < sizes.length; index += 1) {
      if ((mask & (1 << index)) !== 0) {
        removed += sizes[index] ?? 0n;
        bits += 1;
      }
    }
    const remaining = total - removed;
    const term = remaining ** BigInt(length);
    count += bits % 2 === 0 ? term : -term;
  }

  return count < 0n ? 0n : count;
}

export function log2(value: bigint): number {
  if (value <= 0n) {
    throw new Error("Entropy is undefined for an empty set.");
  }

  const binary = value.toString(2);
  if (binary.length <= 53) {
    return Math.log2(Number(value));
  }

  const mantissa = Number.parseInt(binary.slice(0, 53), 2);
  return Math.log2(mantissa) + (binary.length - 53);
}

export function strengthLabel(bits: number): StrengthLabel {
  if (bits < 40) {
    return "Weak";
  }
  if (bits < 60) {
    return "Fair";
  }
  if (bits < 80) {
    return "Strong";
  }
  return "Excellent";
}

export function strengthMeterBlocks(entropyBits: number): number {
  if (!Number.isFinite(entropyBits) || entropyBits <= 0) {
    return 0;
  }
  return Math.min(10, Math.max(0, Math.floor(entropyBits / 8)));
}

export function strengthMeter(entropyBits: number): string {
  const filled = strengthMeterBlocks(entropyBits);
  return `${"█".repeat(filled)}${"░".repeat(10 - filled)}`;
}

export function estimateStrength(config: RandomConfig): StrengthEstimate {
  const validated = validateRandomConfig(config);
  if (!validated.ok) {
    throw new Error("Entropy requires a valid configuration.");
  }

  const compiled = compilePolicyModel(validated.config);
  if (compiled.count <= 0n) {
    throw new Error("Entropy requires a valid configuration.");
  }

  const bits = log2(compiled.count);
  return {
    bits,
    label: strengthLabel(bits),
    poolSize: compiled.constraints.reduce((total, constraint) => total + constraint.characters.length, 0),
    count: compiled.count,
  };
}
