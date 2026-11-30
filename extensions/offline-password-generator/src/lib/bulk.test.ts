import assert from "node:assert/strict";
import { test } from "node:test";
import { collectBatch, createBulkBatch, regenerateBulkItem, resolveBulkConfig, validateBatchSize } from "./bulk";
import { createDefaultConfig } from "./defaults";
import { resetPolicyCompilationCount, policyCompilationCount } from "./policy-count";
import { builtinProfiles } from "./profiles";
import { type PasswordConfig } from "./types";

function restrictive(): PasswordConfig {
  const config = createDefaultConfig();
  config.random = {
    ...config.random,
    uppercase: true,
    lowercase: false,
    numbers: false,
    symbols: true,
    customSymbols: "!",
    excludedCharacters: "BCDEFGHIJKLMNOPQRSTUVWXYZ",
    length: 8,
    policy: {
      ...config.random.policy,
      minimumUppercase: 2,
      minimumLowercase: 0,
      minimumDigits: 0,
      minimumSymbols: 6,
    },
  };
  return config;
}

test("validates batch size and keeps natural duplicates", () => {
  assert.equal(validateBatchSize(1), false);
  assert.equal(validateBatchSize(2), true);
  assert.equal(validateBatchSize(100), true);
  assert.equal(validateBatchSize(101), false);
  const config = createDefaultConfig();
  config.type = "pin";
  const batch = createBulkBatch(
    config,
    2,
    () => 0,
    () => "same",
  );
  assert.equal(batch.length, 2);
  assert.equal(batch[0]?.password, "000000");
  assert.equal(batch[1]?.password, batch[0]?.password);
  assert.notEqual(batch[0], batch[1]);
});

test("prepares one sampler for a batch and can regenerate one result", () => {
  resetPolicyCompilationCount();
  const batch = createBulkBatch(restrictive(), 5, () => 0);
  assert.equal(policyCompilationCount(), 1);
  assert.equal(
    batch.every((item) => item.password.length === 8),
    true,
  );
  const original = batch[1]?.password;
  resetPolicyCompilationCount();
  const next = regenerateBulkItem(batch, batch[0]?.id ?? "", restrictive(), () => 0);
  assert.equal(policyCompilationCount(), 1);
  assert.equal(next?.[1]?.password, original);
  assert.equal(next?.[1]?.id, batch[1]?.id);
});

test("a failed or cancelled batch is not returned as complete", async () => {
  const config = createDefaultConfig();
  config.type = "pin";
  let calls = 0;
  const failed = await collectBatch({
    config,
    count: 2,
    isCancelled: () => false,
    yieldTurn: async () => undefined,
    randomInt: () => {
      calls += 1;
      if (calls > 4) {
        throw new Error("hidden-password");
      }
      return 1;
    },
  });
  assert.deepEqual(failed, { ok: false, reason: "failed" });
  assert.equal(JSON.stringify(failed).includes("hidden-password"), false);
  assert.equal(JSON.stringify(failed).includes("1111"), false);

  let yielded = 0;
  const cancelled = await collectBatch({
    config,
    count: 3,
    isCancelled: () => yielded > 0,
    yieldTurn: async () => {
      yielded += 1;
    },
    randomInt: () => 1,
  });
  assert.deepEqual(cancelled, { ok: false, reason: "cancelled" });
});

test("bulk profile selection does not change saved settings", () => {
  const saved = createDefaultConfig();
  saved.type = "memorable";
  saved.memorable.wordCount = 7;
  const resolved = resolveBulkConfig(saved, builtinProfiles(), { kind: "profile", id: "builtin:strong-random" });
  assert.equal(saved.type, "memorable");
  assert.equal(saved.memorable.wordCount, 7);
  assert.equal(resolved?.type, "random");
  assert.equal(resolved?.memorable.wordCount, 7);
  assert.notEqual(resolved?.random, saved.random);
});
