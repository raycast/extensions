import { buildPools } from "./charset";
import { type RandomConfig } from "./types";

export type PolicyConstraint = {
  characters: string;
  minimum: number;
};

export type CountWeight = {
  count: number;
  weight: bigint;
};

export type SizeModel = {
  count: bigint;
  suffix: bigint[][];
  binomials: bigint[][];
  firstWeights: CountWeight[];
};

let policyCompilations = 0;

export function policyCompilationCount(): number {
  return policyCompilations;
}

export function resetPolicyCompilationCount(): void {
  policyCompilations = 0;
}

export function policyConstraints(config: RandomConfig): PolicyConstraint[] {
  const pools = buildPools(config);
  return [
    { characters: pools.uppercase, minimum: config.policy.minimumUppercase },
    { characters: pools.lowercase, minimum: config.policy.minimumLowercase },
    { characters: pools.numbers, minimum: config.policy.minimumDigits },
    { characters: pools.symbols, minimum: config.policy.minimumSymbols },
  ];
}

export function sizePower(size: number, count: number): bigint {
  if (count === 0) {
    return 1n;
  }
  let result = 1n;
  const base = BigInt(size);
  for (let index = 0; index < count; index += 1) {
    result *= base;
  }
  return result;
}

export function binomialTable(length: number): bigint[][] {
  const table: bigint[][] = [];
  for (let n = 0; n <= length; n += 1) {
    const row = [1n];
    for (let k = 1; k <= n; k += 1) {
      row[k] = (row[k - 1]! * BigInt(n - k + 1)) / BigInt(k);
    }
    table[n] = row;
  }
  return table;
}

function laterMinimum(minimums: readonly number[], poolIndex: number): number {
  let total = 0;
  for (let index = poolIndex + 1; index < minimums.length; index += 1) {
    total += minimums[index] ?? 0;
  }
  return total;
}

export function stepWeights(
  sizes: readonly number[],
  minimums: readonly number[],
  suffix: readonly (readonly bigint[])[],
  binomials: readonly (readonly bigint[])[],
  poolIndex: number,
  remaining: number,
): CountWeight[] {
  const size = sizes[poolIndex] ?? 0;
  const minimum = minimums[poolIndex] ?? 0;
  const restMinimum = laterMinimum(minimums, poolIndex);
  if (remaining < minimum + restMinimum) {
    return [];
  }
  const weights: CountWeight[] = [];
  for (let count = minimum; count <= remaining - restMinimum; count += 1) {
    const rest = suffix[poolIndex + 1]?.[remaining - count] ?? 0n;
    const weight = (binomials[remaining]?.[count] ?? 0n) * sizePower(size, count) * rest;
    if (weight > 0n) {
      weights.push({ count, weight });
    }
  }
  return weights;
}

export function compileSizeModel(sizes: readonly number[], minimums: readonly number[], length: number): SizeModel {
  if (
    sizes.length !== minimums.length ||
    sizes.length === 0 ||
    !Number.isInteger(length) ||
    length < 0 ||
    length > 128 ||
    sizes.some((size) => !Number.isInteger(size) || size < 0) ||
    minimums.some((minimum) => !Number.isInteger(minimum) || minimum < 0)
  ) {
    return { count: 0n, suffix: [], binomials: [], firstWeights: [] };
  }

  const binomials = binomialTable(length);
  const suffix: bigint[][] = Array.from({ length: sizes.length + 1 }, () => Array<bigint>(length + 1).fill(0n));
  const last = sizes.length;
  suffix[last]![0] = 1n;

  for (let pool = last - 1; pool >= 0; pool -= 1) {
    const size = sizes[pool] ?? 0;
    const minimum = minimums[pool] ?? 0;
    const restMinimum = laterMinimum(minimums, pool);
    for (let used = 0; used <= length; used += 1) {
      if (used < minimum + restMinimum) {
        suffix[pool]![used] = 0n;
        continue;
      }
      let total = 0n;
      for (let count = minimum; count <= used - restMinimum; count += 1) {
        const rest = suffix[pool + 1]![used - count] ?? 0n;
        if (rest === 0n) {
          continue;
        }
        total += (binomials[used]?.[count] ?? 0n) * sizePower(size, count) * rest;
      }
      suffix[pool]![used] = total;
    }
  }

  return {
    count: suffix[0]?.[length] ?? 0n,
    suffix,
    binomials,
    firstWeights: stepWeights(sizes, minimums, suffix, binomials, 0, length),
  };
}

export function compilePolicyModel(config: RandomConfig): SizeModel & { constraints: PolicyConstraint[] } {
  policyCompilations += 1;
  const constraints = policyConstraints(config);
  const model = compileSizeModel(
    constraints.map((constraint) => constraint.characters.length),
    constraints.map((constraint) => constraint.minimum),
    config.length,
  );
  return { ...model, constraints };
}

export function countPolicyPasswords(sizes: readonly number[], minimums: readonly number[], length: number): bigint {
  return compileSizeModel(sizes, minimums, length).count;
}
