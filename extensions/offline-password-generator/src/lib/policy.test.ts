import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultConfig, createDefaultRandom, toDraft } from "./defaults";
import { defaultPolicyFor, toggleRandomCategory, usesLegacySampler } from "./policy";
import { compilePolicyModel, countPolicyPasswords, policyConstraints } from "./policy-count";
import { countValidPasswords } from "./strength";
import { type RandomConfig, type RandomPolicy } from "./types";
import { parseStoredConfig, validateConfig, validateDraft } from "./validate";

function config(
  overrides: Partial<Omit<RandomConfig, "policy">> & { policy?: Partial<RandomPolicy> } = {},
): RandomConfig {
  const { policy, ...rest } = overrides;
  const merged = { ...createDefaultRandom(), ...rest };
  return { ...merged, policy: { ...defaultPolicyFor(merged), ...policy } };
}

test("default policy matches the historical at-least-one rule", () => {
  const random = createDefaultRandom();
  assert.equal(usesLegacySampler(random), true);
  assert.deepEqual(random.policy, defaultPolicyFor(random));
  const disabled = config({ symbols: false, policy: { minimumSymbols: 0 } });
  assert.equal(usesLegacySampler(disabled), true);
  const optional = config({ policy: { minimumUppercase: 0 } });
  assert.equal(usesLegacySampler(optional), false);
});

test("rejects impossible policy combinations", () => {
  const sum = validateConfig({
    ...createDefaultConfig(),
    random: config({
      length: 5,
      policy: { minimumUppercase: 2, minimumLowercase: 2, minimumDigits: 2, minimumSymbols: 2 },
    }),
  });
  assert.equal(sum.ok, false);

  const disabled = validateConfig({
    ...createDefaultConfig(),
    random: config({ symbols: false, policy: { minimumSymbols: 1 } }),
  });
  assert.equal(disabled.ok, false);

  const bounds = validateConfig({
    ...createDefaultConfig(),
    random: config({ length: 8, policy: { minimumLength: 12, maximumLength: 16 } }),
  });
  assert.equal(bounds.ok, false);

  const reversed = validateDraft({
    ...toDraft(createDefaultConfig()),
    random: { ...toDraft(createDefaultConfig()).random, minimumLength: "20", maximumLength: "10" },
  });
  assert.equal(reversed.ok, false);
});

test("category toggles keep minimums possible", () => {
  const draft = toDraft(createDefaultConfig());
  const disabled = toggleRandomCategory(draft, "symbols");
  assert.equal(disabled.random.symbols, false);
  assert.equal(disabled.random.minimumSymbols, "0");
  assert.equal(disabled.random.minimumUppercase, draft.random.minimumUppercase);
  const enabled = toggleRandomCategory(disabled, "symbols");
  assert.equal(enabled.random.symbols, true);
  assert.equal(enabled.random.minimumSymbols, "1");
});

test("filtered pools and legacy counts use the same constraints", () => {
  const random = config({
    uppercase: true,
    lowercase: true,
    numbers: false,
    symbols: false,
    excludedCharacters: "a",
    length: 4,
    policy: { minimumDigits: 0, minimumSymbols: 0 },
  });
  const constraints = policyConstraints(random);
  assert.equal(constraints[1]?.characters.includes("a"), false);
  assert.equal(constraints[2]?.characters, "");
  assert.equal(constraints[3]?.characters, "");
  const count = compilePolicyModel(random).count;
  assert.equal(count, countPolicyPasswords([26, 25, 0, 0], [1, 1, 0, 0], 4));
  assert.equal(count, countValidPasswords([26, 25], 4));
});

test("counts zero minimums, disabled pools, maximum length, and restrictive policies", () => {
  const digits = config({
    uppercase: false,
    lowercase: false,
    numbers: true,
    symbols: false,
    length: 4,
    policy: { minimumUppercase: 0, minimumLowercase: 0, minimumDigits: 0, minimumSymbols: 0 },
  });
  assert.equal(compilePolicyModel(digits).count, 10n ** 4n);

  const longest = config({
    uppercase: false,
    lowercase: true,
    numbers: false,
    symbols: false,
    length: 128,
    excludedCharacters: "cdefghijklmnopqrstuvwxyz",
    policy: { minimumUppercase: 0, minimumLowercase: 0, minimumDigits: 0, minimumSymbols: 0, maximumLength: 128 },
  });
  assert.equal(compilePolicyModel(longest).count, 2n ** 128n);

  const restrictive = config({
    uppercase: true,
    lowercase: false,
    numbers: false,
    symbols: true,
    customSymbols: "!",
    excludedCharacters: "BCDEFGHIJKLMNOPQRSTUVWXYZ",
    length: 8,
    policy: { minimumUppercase: 2, minimumLowercase: 0, minimumDigits: 0, minimumSymbols: 6 },
  });
  assert.equal(compilePolicyModel(restrictive).count, 28n);
  assert.equal(parseStoredConfig(JSON.stringify({ version: 2, config: { password: "nope" } })).status, "corrupt");
});
