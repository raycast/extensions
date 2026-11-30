import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultRandom } from "./defaults";
import { PasswordGenerationError, RandomSourceError } from "./generate";
import { defaultPolicyFor } from "./policy";
import { compileSizeModel, countPolicyPasswords } from "./policy-count";
import { createPolicySampler, randomBelow } from "./policy-sample";
import { type RandomConfig, type RandomPolicy } from "./types";

function config(
  overrides: Partial<Omit<RandomConfig, "policy">> & { policy?: Partial<RandomPolicy> } = {},
): RandomConfig {
  const { policy, ...rest } = overrides;
  const merged = { ...createDefaultRandom(), ...rest };
  return { ...merged, policy: { ...defaultPolicyFor(merged), ...policy } };
}

function brute(pools: readonly string[], minimums: readonly number[], length: number): string[] {
  const found: string[] = [];
  const visit = (position: number, counts: number[], prefix: string): void => {
    if (position === length) {
      if (counts.every((count, index) => count >= (minimums[index] ?? 0))) {
        found.push(prefix);
      }
      return;
    }
    pools.forEach((pool, index) => {
      for (const character of pool) {
        const next = [...counts];
        next[index] = (next[index] ?? 0) + 1;
        visit(position + 1, next, prefix + character);
      }
    });
  };
  visit(
    0,
    pools.map(() => 0),
    "",
  );
  return found;
}

test("first-pool weights are the exact branch weights", () => {
  const model = compileSizeModel([2, 2], [0, 0], 2);
  assert.deepEqual(model.firstWeights, [
    { count: 0, weight: 4n },
    { count: 1, weight: 8n },
    { count: 2, weight: 4n },
  ]);
  const total = model.firstWeights.reduce((sum, option) => sum + option.weight, 0n);
  assert.equal(total, model.count);
  assert.equal(model.count, 16n);
});

test("small password spaces match an exhaustive enumeration", () => {
  const pools = ["A", "b"];
  const minimums = [1, 1];
  const enumerated = brute(pools, minimums, 4);
  assert.equal(countPolicyPasswords([1, 1], minimums, 4), BigInt(enumerated.length));
  assert.equal(enumerated.length, 14);
  const exact = brute(pools, [2, 2], 4);
  assert.equal(countPolicyPasswords([1, 1], [2, 2], 4), BigInt(exact.length));
  assert.equal(exact.length, 6);
});

test("scripted sampling stays inside the exhaustive space", () => {
  const random = config({
    uppercase: true,
    lowercase: true,
    numbers: false,
    symbols: false,
    excludedCharacters: "BCDEFGHIJKLMNOPQRSTUVWXYZacdefghijklmnopqrstuvwxyz",
    length: 4,
    policy: { minimumUppercase: 2, minimumLowercase: 2, minimumDigits: 0, minimumSymbols: 0 },
  });
  const draws = [3, 2, 1, 0, 0, 0, 0];
  let index = 0;
  const sampler = createPolicySampler(random, {
    randomBelow: () => 0n,
    randomInt: () => draws[index++] ?? 0,
  });
  const password = sampler.sample();
  const space = brute(["A", "b"], [2, 2], 4);
  assert.equal(space.includes(password), true);
  assert.equal(password, "AAbb");
  assert.equal([...password].filter((character) => character === "A").length, 2);
});

test("randomBelow rejects biased residues and bad limits", () => {
  assert.throws(() => randomBelow(0n, () => Buffer.from([0])), RandomSourceError);
  assert.equal(
    randomBelow(1n, () => Buffer.from([200])),
    0n,
  );
  let calls = 0;
  const rejected = randomBelow(3n, () => {
    calls += 1;
    return Buffer.from([calls === 1 ? 255 : 0]);
  });
  assert.equal(rejected, 0n);
  assert.equal(calls, 2);
  assert.equal(
    randomBelow(3n, () => Buffer.from([254])),
    2n,
  );
  assert.throws(() => randomBelow(3n, () => Buffer.alloc(0)), RandomSourceError);
  assert.throws(() => randomBelow(3n, () => Buffer.from([255])), RandomSourceError);
});

test("an impossible policy throws before drawing", () => {
  let draws = 0;
  const random = config({ length: 4, policy: { minimumUppercase: 5 } });
  assert.throws(
    () =>
      createPolicySampler(random, {
        randomBelow: () => 0n,
        randomInt: () => {
          draws += 1;
          return 0;
        },
      }),
    PasswordGenerationError,
  );
  assert.equal(draws, 0);
});
