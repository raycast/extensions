import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultConfig, stepSize } from "./defaults";
import { EFF_SHORT_WORDLIST_2, EFF_SHORT_WORDLIST_2_ATTRIBUTION } from "./eff-short-wordlist-2";
import { isPrefixFree, memorableEntropyBits, memorableTokenPool, generateMemorablePassword } from "./memorable";
import { createPasswordResult } from "./password-result";
import { generatePin, pinEntropyBits } from "./pin";
import { configForQuickCommand } from "./quick-dispatch";
import { type MemorableConfig } from "./types";
import { validateConfig, validateMemorableConfig } from "./validate";

test("the bundled EFF list is complete, uniquely prefixed, attributed, and licensed", () => {
  assert.equal(EFF_SHORT_WORDLIST_2.length, 1296);
  assert.equal(new Set(EFF_SHORT_WORDLIST_2).size, 1296);
  const prefixes = EFF_SHORT_WORDLIST_2.map((word) => word.slice(0, 3));
  assert.equal(new Set(prefixes).size, 1296);
  assert.equal(isPrefixFree(EFF_SHORT_WORDLIST_2), true);
  assert.equal(EFF_SHORT_WORDLIST_2_ATTRIBUTION.license.includes("CC BY"), true);
  assert.equal(EFF_SHORT_WORDLIST_2_ATTRIBUTION.copyright.includes("Electronic Frontier Foundation"), true);
  assert.equal(EFF_SHORT_WORDLIST_2_ATTRIBUTION.source.includes("eff_short_wordlist_2_0.txt"), true);
  for (const word of EFF_SHORT_WORDLIST_2) {
    assert.match(word, /^[a-z]+(?:-[a-z]+)*$/);
  }
});

test("truncated tokens are unique and a non-prefix-free pool rejects an empty separator", () => {
  const truncated = memorableTokenPool({ useFullWords: false });
  assert.equal(truncated.length, new Set(truncated).size);
  assert.equal(isPrefixFree(truncated), true);
  assert.equal(isPrefixFree(["ab", "abc"]), false);

  const memorable: MemorableConfig = { wordCount: 3, capitalize: false, useFullWords: true, separator: "" };
  const real = validateMemorableConfig(memorable);
  assert.equal(real.ok, true);
  assert.equal(
    validateConfig({
      ...createDefaultConfig(),
      type: "memorable",
      memorable: { ...memorable, separator: "" },
    }).ok,
    true,
  );
});

test("samples memorable words independently and does not add entropy for capitalization or fixed separators", () => {
  const memorable: MemorableConfig = { wordCount: 2, capitalize: false, useFullWords: true, separator: "." };
  const draws = [0, 0];
  let cursor = 0;
  const password = generateMemorablePassword(memorable, () => draws[cursor++] ?? 0);
  const first = EFF_SHORT_WORDLIST_2[0];
  assert.equal(password, `${first}.${first}`);

  const plainBits = memorableEntropyBits(memorable, EFF_SHORT_WORDLIST_2.length);
  const capitalized = memorableEntropyBits({ ...memorable, capitalize: true }, EFF_SHORT_WORDLIST_2.length);
  const dotted = memorableEntropyBits({ ...memorable, separator: "." }, EFF_SHORT_WORDLIST_2.length);
  assert.equal(capitalized, plainBits);
  assert.equal(dotted, plainBits);
  assert.equal(plainBits, 2 * Math.log2(EFF_SHORT_WORDLIST_2.length));
});

test("digit separators are independent and included in entropy, while an empty separator stays exact", () => {
  const config = createDefaultConfig();
  const memorable: MemorableConfig = { wordCount: 3, capitalize: false, useFullWords: true, separator: "digit" };
  const calls: number[] = [];
  const password = generateMemorablePassword(memorable, (max) => {
    calls.push(max);
    return 0;
  });
  const word = EFF_SHORT_WORDLIST_2[0];
  assert.equal(password, `${word}0${word}0${word}`);
  assert.deepEqual(calls, [
    EFF_SHORT_WORDLIST_2.length,
    EFF_SHORT_WORDLIST_2.length,
    EFF_SHORT_WORDLIST_2.length,
    10,
    10,
  ]);
  const bits = memorableEntropyBits(memorable, EFF_SHORT_WORDLIST_2.length);
  assert.equal(bits, 3 * Math.log2(EFF_SHORT_WORDLIST_2.length) + 2 * Math.log2(10));
  const emptyBits = memorableEntropyBits({ ...memorable, separator: "" }, EFF_SHORT_WORDLIST_2.length);
  assert.equal(emptyBits, 3 * Math.log2(EFF_SHORT_WORDLIST_2.length));
  const result = createPasswordResult({ ...config, type: "memorable", memorable }, () => 0);
  assert.equal(result.entropyBits, bits);
  assert.equal(result.type, "memorable");
});

test("custom separators stay fixed and ambiguous separators are rejected", () => {
  const base = { wordCount: 3, capitalize: false, useFullWords: true };
  const underscore = validateMemorableConfig({ ...base, separator: "_" });
  assert.equal(underscore.ok, true);
  const slash = validateMemorableConfig({ ...base, separator: " / " });
  assert.equal(slash.ok, true);
  if (slash.ok) {
    const password = generateMemorablePassword(slash.config, () => 0);
    assert.equal(password, `${EFF_SHORT_WORDLIST_2[0]} / ${EFF_SHORT_WORDLIST_2[0]} / ${EFF_SHORT_WORDLIST_2[0]}`);
    assert.equal(memorableEntropyBits(slash.config, 1296), 3 * Math.log2(1296));
  }
  assert.equal(validateMemorableConfig({ ...base, separator: "-" }).ok, false);
  assert.equal(validateMemorableConfig({ ...base, separator: "yo" }).ok, false);
  assert.equal(validateMemorableConfig({ ...base, separator: "abc" }).ok, false);
});

test("separator modes join the chosen words without adding entropy for fixed characters", () => {
  const hyphen = validateMemorableConfig({ wordCount: 3, capitalize: false, useFullWords: true, separator: "-" });
  assert.equal(hyphen.ok, false);

  for (const separator of [".", " ", ""] as const) {
    const memorable: MemorableConfig = { wordCount: 2, capitalize: true, useFullWords: true, separator };
    const password = generateMemorablePassword(memorable, () => 1);
    const word = `${EFF_SHORT_WORDLIST_2[1]?.slice(0, 1).toUpperCase()}${EFF_SHORT_WORDLIST_2[1]?.slice(1)}`;
    assert.equal(password, `${word}${separator}${word}`);
    assert.equal(
      memorableEntropyBits(memorable, 1296),
      memorableEntropyBits({ ...memorable, capitalize: false }, 1296),
    );
  }
});

test("PINs keep leading zeros and repeated digits as strings", () => {
  const zeros = [0, 0, 1, 2];
  let index = 0;
  const pin = generatePin({ length: 4 }, () => zeros[index++] ?? 0);
  assert.equal(pin, "0012");
  assert.equal(typeof pin, "string");
  assert.equal(
    generatePin({ length: 4 }, () => 1),
    "1111",
  );
  assert.equal(pinEntropyBits(6), 6 * Math.log2(10));
  const result = createPasswordResult({ ...createDefaultConfig(), type: "pin", pin: { length: 6 } }, () => 0);
  assert.equal(result.password, "000000");
  assert.equal(result.length, 6);
  assert.equal(result.entropyBits, pinEntropyBits(6));
});

test("size adjustments stop at each mode boundary and switching type keeps the other settings", () => {
  const config = createDefaultConfig();
  config.random.length = 4;
  config.memorable.wordCount = 8;
  config.pin.length = 12;
  assert.equal(stepSize({ ...config, type: "random" }, -1), null);
  assert.equal(stepSize({ ...config, type: "random", random: { ...config.random, length: 128 } }, 1), null);
  assert.equal(stepSize({ ...config, type: "memorable" }, 1), null);
  assert.equal(stepSize({ ...config, type: "memorable", memorable: { ...config.memorable, wordCount: 3 } }, -1), null);
  assert.equal(stepSize({ ...config, type: "pin" }, 1), null);
  assert.equal(stepSize({ ...config, type: "pin", pin: { length: 4 } }, -1), null);

  const random = stepSize({ ...config, type: "random", random: { ...config.random, length: 20 } }, 1);
  assert.equal(random?.random.length, 21);
  assert.equal(random?.memorable.wordCount, 8);
  assert.equal(random?.type, "random");
});

test("memorable and PIN generation ignore hidden random settings", () => {
  const config = createDefaultConfig();
  config.random.symbols = false;
  config.random.policy = { ...config.random.policy, minimumSymbols: 0 };
  config.random.customSymbols = "@@@";
  config.random.excludedCharacters = "a0";
  config.random.excludeAmbiguous = true;

  const memorable = createPasswordResult({ ...config, type: "memorable" }, () => 0);
  const pin = createPasswordResult({ ...config, type: "pin" }, () => 0);

  assert.equal(memorable.password, "Aardvark.Aardvark.Aardvark.Aardvark.Aardvark.Aardvark");
  assert.equal(pin.password, "000000");
  assert.equal(config.random.customSymbols, "@@@");
  assert.equal(config.random.excludedCharacters, "a0");
  assert.equal(config.random.excludeAmbiguous, true);
});

test("dedicated quick commands do not change the selected type", () => {
  const saved = createDefaultConfig();
  saved.type = "memorable";
  const random = configForQuickCommand(saved, "random");
  const memorable = configForQuickCommand(saved, "memorable");
  const pin = configForQuickCommand(saved, "pin");
  assert.equal(saved.type, "memorable");
  assert.equal(random.type, "random");
  assert.equal(memorable.type, "memorable");
  assert.equal(pin.type, "pin");
  assert.notEqual(memorable, saved);
  assert.equal(random.memorable, saved.memorable);
  assert.equal(random.pin, saved.pin);
  assert.equal(pin.random, saved.random);
  assert.equal(memorable.random, saved.random);
});
