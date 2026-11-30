import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultConfig, toDraft } from "./defaults";
import { CONFIG_STORAGE_KEY, type PasswordConfig, type RandomConfig } from "./types";
import {
  interactiveRecovery,
  parseStoredConfig,
  quickPasswordDecision,
  serializeConfig,
  validateConfig,
  validateDraft,
} from "./validate";

function config(overrides: Partial<RandomConfig> = {}): PasswordConfig {
  const base = createDefaultConfig();
  return { ...base, random: { ...base.random, ...overrides } };
}

const secret = "not-a-stored-password";

test("rejects invalid lengths and empty or illegal character sets", () => {
  for (const length of ["", "3", "129", "20.5", "20abc", "1e2"]) {
    const draft = toDraft(config());
    const result = validateDraft({
      ...draft,
      random: { ...draft.random, length, customSymbols: draft.random.customSymbols, excludedCharacters: "" },
    });
    assert.equal(result.ok, false);
  }

  const noCategories = validateConfig(config({ uppercase: false, lowercase: false, numbers: false, symbols: false }));
  assert.equal(noCategories.ok, false);

  const lettersAsSymbols = validateConfig(config({ customSymbols: "abc" }));
  assert.equal(lettersAsSymbols.ok, false);

  const emptySymbols = validateConfig(
    config({ uppercase: false, lowercase: false, numbers: false, symbols: true, customSymbols: "" }),
  );
  assert.equal(emptySymbols.ok, false);

  const ambiguousEmptiesSymbols = validateConfig(
    config({
      uppercase: false,
      lowercase: false,
      numbers: false,
      symbols: true,
      customSymbols: "|",
      excludeAmbiguous: true,
    }),
  );
  assert.equal(ambiguousEmptiesSymbols.ok, false);
});

test("accepts a trimmed whole-number length and canonicalizes it", () => {
  const draft = toDraft(config());
  const result = validateDraft({
    ...draft,
    random: {
      ...draft.random,
      length: " 020 ",
      uppercase: true,
      lowercase: false,
      numbers: false,
      symbols: false,
      customSymbols: "",
      excludeAmbiguous: false,
      excludedCharacters: "",
      minimumUppercase: "1",
      minimumLowercase: "0",
      minimumDigits: "0",
      minimumSymbols: "0",
    },
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.config.random.length, 20);
  }
});

test("classifies missing, valid, corrupt, and unsupported storage", () => {
  assert.deepEqual(parseStoredConfig(undefined), { status: "missing" });
  assert.deepEqual(parseStoredConfig(null), { status: "missing" });

  const valid = parseStoredConfig(serializeConfig(config({ length: 12, excludedCharacters: "aA" })));
  assert.equal(valid.status, "valid");
  if (valid.status === "valid") {
    assert.equal(valid.config.random.length, 12);
    assert.equal(valid.config.random.excludedCharacters, "aA");
    assert.equal(JSON.stringify(valid).includes("password"), false);
  }

  assert.equal(parseStoredConfig("{").status, "corrupt");
  assert.equal(parseStoredConfig(42).status, "corrupt");
  assert.equal(parseStoredConfig("[]").status, "corrupt");
  assert.equal(parseStoredConfig(JSON.stringify({ version: 1 })).status, "corrupt");
  assert.equal(parseStoredConfig(JSON.stringify({ version: "1", config: config() })).status, "corrupt");
  assert.equal(parseStoredConfig(JSON.stringify({ version: 1, config: config(), extra: true })).status, "corrupt");
  assert.equal(
    parseStoredConfig(JSON.stringify({ version: 1, config: { ...config(), length: "20" } })).status,
    "corrupt",
  );
  assert.equal(
    parseStoredConfig(JSON.stringify({ version: 1, config: { ...config(), uppercase: "yes" } })).status,
    "corrupt",
  );
  assert.equal(parseStoredConfig(JSON.stringify({ version: 1, config: config({ length: 2 }) })).status, "corrupt");

  const secretDocument = parseStoredConfig(JSON.stringify({ version: 1, config: config(), password: secret }));
  assert.equal(secretDocument.status, "corrupt");
  assert.equal(JSON.stringify(secretDocument).includes(secret), false);

  assert.equal(parseStoredConfig(JSON.stringify({ version: 4, config: config() })).status, "unsupported-version");
  assert.equal(parseStoredConfig(JSON.stringify({ version: 0 })).status, "unsupported-version");
  const futureSecret = parseStoredConfig(JSON.stringify({ version: 4, password: secret }));
  assert.equal(futureSecret.status, "unsupported-version");
  assert.equal(JSON.stringify(futureSecret).includes(secret), false);
});

test("quick commands copy only missing or valid storage and never return a secret", () => {
  const missing = quickPasswordDecision({ status: "missing" });
  assert.equal(missing.action, "copy");
  const valid = quickPasswordDecision({ status: "valid", config: config({ length: 8 }) });
  assert.equal(valid.action, "copy");
  if (valid.action === "copy") {
    assert.equal(valid.config.random.length, 8);
  }

  const corrupt = quickPasswordDecision({ status: "corrupt" });
  const unsupported = quickPasswordDecision({ status: "unsupported-version" });
  assert.equal(corrupt.action, "abort");
  assert.equal(unsupported.action, "abort");
  assert.equal(JSON.stringify(corrupt).includes(secret), false);
  assert.equal(JSON.stringify(unsupported).includes(secret), false);
});

test("the form restores defaults from corrupt storage and leaves an unsupported version untouched", () => {
  const corrupt = interactiveRecovery({ status: "corrupt" });
  assert.equal(corrupt.persistDefaults, true);
  assert.equal(corrupt.config.random.length, createDefaultConfig().random.length);
  assert.match(corrupt.warning ?? "", /Defaults restored/);

  const unsupported = interactiveRecovery({ status: "unsupported-version" });
  assert.equal(unsupported.persistDefaults, false);
  assert.equal(unsupported.config.random.length, createDefaultConfig().random.length);

  const valid = interactiveRecovery({ status: "valid", config: config({ length: 9 }) });
  assert.equal(valid.persistDefaults, false);
  assert.equal(valid.config.random.length, 9);
  assert.equal(valid.warning, null);
});

test("migrates a version 2 document by adding the historical category minimums", () => {
  const current = config({ length: 15 });
  const { policy, ...legacyRandom } = current.random;
  void policy;
  const raw = JSON.stringify({
    version: 2,
    config: { type: current.type, random: legacyRandom, memorable: current.memorable, pin: current.pin },
  });
  const parsed = parseStoredConfig(raw);
  assert.equal(parsed.status, "legacy");
  if (parsed.status === "legacy") {
    assert.equal(parsed.config.random.length, 15);
    assert.equal(parsed.config.random.policy.minimumUppercase, 1);
    assert.equal(parsed.config.random.policy.minimumLength, 4);
    assert.equal(parsed.config.random.policy.maximumLength, 128);
    assert.equal(parsed.config.memorable.wordCount, current.memorable.wordCount);
  }
});

test("rejects a nested password field without returning the secret", () => {
  const nested = parseStoredConfig(JSON.stringify({ version: 3, config: config(), profiles: [{ password: secret }] }));
  assert.equal(nested.status, "corrupt");
  assert.equal(JSON.stringify(nested).includes(secret), false);
});

test("serialized settings have a version and no password field", () => {
  const raw = serializeConfig(config());
  const parsed = JSON.parse(raw) as { version: number; config: PasswordConfig; password?: string };
  assert.equal(parsed.version, 3);
  assert.equal(parsed.password, undefined);
  assert.equal(raw.includes(CONFIG_STORAGE_KEY), false);
  assert.throws(() => serializeConfig(config({ length: 3 })));
});
