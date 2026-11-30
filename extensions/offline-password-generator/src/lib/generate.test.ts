import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPools, LOWERCASE, NUMBERS, UPPERCASE } from "./charset";
import { createDefaultRandom } from "./defaults";
import { defaultPolicyFor } from "./policy";
import { generatePassword, PasswordGenerationError, RandomSourceError } from "./generate";
import { failureMessage } from "./errors";
import { PersistenceError } from "./errors";
import { buildPreview } from "./preview";
import { estimateStrength } from "./strength";
import { AMBIGUOUS_CHARACTERS, type RandomConfig, type RandomPolicy } from "./types";
import { validateRandomConfig } from "./validate";

function config(
  overrides: Partial<Omit<RandomConfig, "policy">> & { policy?: Partial<RandomPolicy> } = {},
): RandomConfig {
  const { policy, ...rest } = overrides;
  const merged = { ...createDefaultRandom(), ...rest };
  return { ...merged, policy: { ...defaultPolicyFor(merged), ...policy } };
}

function categoryMasks(): Array<Pick<RandomConfig, "uppercase" | "lowercase" | "numbers" | "symbols">> {
  const masks = [];
  for (let mask = 1; mask < 16; mask += 1) {
    masks.push({
      uppercase: (mask & 1) !== 0,
      lowercase: (mask & 2) !== 0,
      numbers: (mask & 4) !== 0,
      symbols: (mask & 8) !== 0,
    });
  }
  return masks;
}

test("generates the requested length, including 128 characters", () => {
  for (const length of [4, 20, 128]) {
    const password = generatePassword(config({ length }));
    assert.equal(password.length, length);
  }
});

test("covers every non-empty category combination", () => {
  assert.equal(categoryMasks().length, 15);
  for (const mask of categoryMasks()) {
    const current = config({ ...mask, length: 12, excludeAmbiguous: false, excludedCharacters: "" });
    const pools = buildPools(current);
    for (let sample = 0; sample < 8; sample += 1) {
      const password = generatePassword(current);
      assert.equal(password.length, 12);
      for (const character of password) {
        assert.equal(pools.alphabet.includes(character), true);
      }
      for (const pool of pools.enabled) {
        assert.equal(
          [...password].some((character) => pool.includes(character)),
          true,
        );
      }
      if (!mask.uppercase) {
        assert.equal(
          [...password].some((character) => UPPERCASE.includes(character)),
          false,
        );
      }
      if (!mask.lowercase) {
        assert.equal(
          [...password].some((character) => LOWERCASE.includes(character)),
          false,
        );
      }
      if (!mask.numbers) {
        assert.equal(
          [...password].some((character) => NUMBERS.includes(character)),
          false,
        );
      }
      if (!mask.symbols) {
        assert.equal(
          [...password].some((character) => current.customSymbols.includes(character)),
          false,
        );
      }
    }
  }
});

test("uses only custom symbols and keeps duplicates out of the pool", () => {
  const validated = validateRandomConfig(
    config({ symbols: true, uppercase: false, lowercase: false, numbers: false, customSymbols: "!!##$$" }),
  );
  assert.equal(validated.ok, true);
  if (!validated.ok) {
    return;
  }
  assert.equal(validated.config.customSymbols, "!#$");
  const password = generatePassword(validated.config);
  assert.equal(
    [...password].every((character) => validated.config.customSymbols.includes(character)),
    true,
  );
});

test("removes ambiguous characters only when that option is on", () => {
  const current = config({ customSymbols: "!|?", excludeAmbiguous: true, length: 64 });
  for (let sample = 0; sample < 10; sample += 1) {
    const password = generatePassword(current);
    for (const character of AMBIGUOUS_CHARACTERS) {
      assert.equal(password.includes(character), false);
    }
  }
});

test("applies custom exclusions case-sensitively to every enabled pool", () => {
  const current = config({
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
    customSymbols: "!?",
    excludedCharacters: "aA1!",
    length: 48,
  });
  const validated = validateRandomConfig(current);
  assert.equal(validated.ok, true);
  if (!validated.ok) {
    return;
  }
  const pools = buildPools(validated.config);
  assert.equal(pools.lowercase.includes("a"), false);
  assert.equal(pools.uppercase.includes("A"), false);
  assert.equal(pools.uppercase.includes("B"), true);
  assert.equal(pools.lowercase.includes("b"), true);
  assert.equal(pools.numbers.includes("1"), false);
  assert.equal(pools.numbers.includes("2"), true);
  assert.equal(pools.symbols.includes("!"), false);
  const password = generatePassword(validated.config);
  for (const character of "aA1!") {
    assert.equal(password.includes(character), false);
  }
});

test("deduplicates excluded characters without folding case", () => {
  const validated = validateRandomConfig(config({ excludedCharacters: "aaAAaa  " }));
  assert.equal(validated.ok, true);
  if (!validated.ok) {
    return;
  }
  assert.equal(validated.config.excludedCharacters, "aA");
});

test("stops when rejection sampling is exhausted and does not return a biased password", () => {
  let draws = 0;
  const current = config({ uppercase: true, lowercase: true, numbers: false, symbols: false, length: 4 });
  assert.throws(
    () =>
      generatePassword(current, {
        maxAttempts: 3,
        randomInt: () => {
          draws += 1;
          return 0;
        },
      }),
    (error: unknown) => error instanceof PasswordGenerationError && error.attempts === 3,
  );
  assert.equal(draws, 12);
});

test("rejects an out-of-range random draw instead of wrapping it", () => {
  assert.throws(() => generatePassword(config({ length: 4 }), { randomInt: () => 10_000 }), RandomSourceError);
});

test("failure text never contains a generated password", () => {
  const password = generatePassword(config({ length: 32 }));
  const messages = [
    failureMessage("generate"),
    failureMessage("save"),
    failureMessage("copy"),
    failureMessage("paste"),
    failureMessage("load"),
    new PasswordGenerationError(10).message,
    new PersistenceError().message,
    new RandomSourceError().message,
  ];
  for (const message of messages) {
    assert.equal(message.includes(password), false);
  }
});

test("a 128 character password stays intact in the visible preview and clears when generation fails", () => {
  const password = generatePassword(config({ length: 128 }));
  const strength = estimateStrength(config({ length: 128 }));
  const visible = buildPreview(password, true, strength);
  assert.equal(visible.passwordText, password);
  assert.equal(visible.passwordText.length, 128);
  assert.equal(visible.hasPassword, true);
  assert.match(visible.strengthText, /^[█░]{10} /);
  assert.match(visible.entropyText, /^\d+\.\d bits$/);

  const hidden = buildPreview(password, false, strength);
  assert.equal(hidden.passwordText, "•".repeat(128));
  assert.equal(hidden.passwordText.includes(password), false);

  const cleared = buildPreview(null, true, null);
  assert.equal(cleared.hasPassword, false);
  assert.equal(cleared.strengthText, "—");
  assert.equal(cleared.entropyText, "—");
  assert.equal(cleared.passwordText.includes(password), false);
});
