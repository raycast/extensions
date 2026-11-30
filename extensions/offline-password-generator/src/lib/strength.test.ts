import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPools } from "./charset";
import { createDefaultRandom } from "./defaults";
import { defaultPolicyFor } from "./policy";
import { countValidPasswords, estimateStrength, log2, strengthLabel, strengthMeterBlocks } from "./strength";
import { type RandomConfig, type RandomPolicy } from "./types";

function config(
  overrides: Partial<Omit<RandomConfig, "policy">> & { policy?: Partial<RandomPolicy> } = {},
): RandomConfig {
  const { policy, ...rest } = overrides;
  const merged = { ...createDefaultRandom(), ...rest };
  return { ...merged, policy: { ...defaultPolicyFor(merged), ...policy } };
}

function bruteForce(poolSizes: readonly number[], length: number): bigint {
  let count = 0n;
  const visit = (position: number, seen: number): void => {
    if (position === length) {
      if (seen === (1 << poolSizes.length) - 1) {
        count += 1n;
      }
      return;
    }
    for (let pool = 0; pool < poolSizes.length; pool += 1) {
      const size = poolSizes[pool] ?? 0;
      for (let index = 0; index < size; index += 1) {
        visit(position + 1, seen | (1 << pool));
      }
    }
  };
  visit(0, 0);
  return count;
}

test("matches brute-force counts and exact powers of two", () => {
  assert.equal(countValidPasswords([2, 2], 2), 8n);
  assert.equal(log2(8n), 3);
  assert.equal(countValidPasswords([1, 1, 1, 1], 4), 24n);
  const cases = [
    [2, 2],
    [3, 1],
    [2, 2, 2],
  ];
  for (const sizes of cases) {
    for (const length of [2, 3]) {
      if (length < sizes.length) {
        continue;
      }
      assert.equal(countValidPasswords(sizes, length), bruteForce(sizes, length));
    }
  }
});

test("calculates entropy from the pools left after case-sensitive exclusions", () => {
  const withoutLower = config({
    uppercase: true,
    lowercase: true,
    numbers: false,
    symbols: false,
    excludedCharacters: "ab",
    length: 4,
    excludeAmbiguous: false,
  });
  const withoutUpper = config({ ...withoutLower, excludedCharacters: "A" });
  const lowerPools = buildPools(withoutLower);
  const upperPools = buildPools(withoutUpper);
  assert.equal(lowerPools.lowercase.includes("a"), false);
  assert.equal(lowerPools.lowercase.includes("b"), false);
  assert.equal(lowerPools.uppercase.includes("A"), true);
  assert.equal(upperPools.uppercase.includes("A"), false);
  assert.equal(upperPools.lowercase.includes("a"), true);

  const lowerSizes = lowerPools.enabled.map((pool) => pool.length);
  const upperSizes = upperPools.enabled.map((pool) => pool.length);
  assert.deepEqual(lowerSizes, [26, 24]);
  assert.deepEqual(upperSizes, [25, 26]);

  const lowerStrength = estimateStrength(withoutLower);
  const upperStrength = estimateStrength(withoutUpper);
  assert.equal(lowerStrength.count, countValidPasswords(lowerSizes, 4));
  assert.equal(upperStrength.count, countValidPasswords(upperSizes, 4));
  assert.notEqual(lowerStrength.count, upperStrength.count);
  assert.equal(lowerStrength.poolSize, 50);
  assert.ok(Math.abs(lowerStrength.bits - log2(lowerStrength.count)) < 1e-9);
});

test("labels strength from the exact entropy", () => {
  assert.equal(strengthLabel(39.9), "Weak");
  assert.equal(strengthLabel(40), "Fair");
  assert.equal(strengthLabel(59.9), "Fair");
  assert.equal(strengthLabel(60), "Strong");
  assert.equal(strengthLabel(79.9), "Strong");
  assert.equal(strengthLabel(80), "Excellent");
  const strong = estimateStrength(config({ length: 20 }));
  assert.equal(strong.label, strengthLabel(strong.bits));
  assert.ok(strong.bits > 80);
  assert.equal(strengthMeterBlocks(0), 0);
  assert.equal(strengthMeterBlocks(7.9), 0);
  assert.equal(strengthMeterBlocks(8), 1);
  assert.equal(strengthMeterBlocks(79), 9);
  assert.equal(strengthMeterBlocks(80), 10);
  assert.equal(strengthMeterBlocks(1000), 10);
});
