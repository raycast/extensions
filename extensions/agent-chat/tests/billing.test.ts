import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateRequestCost, formatCost } from "../src/lib/billing.ts";
import type { ChatConfig, TokenUsage } from "../src/lib/model.ts";

const official: ChatConfig = {
  endpoint: "https://api.deepseek.com/v1",
  model: "deepseek-flash",
};
const usage: TokenUsage = {
  input: 1_000_000,
  output: 500_000,
  total: 1_500_000,
  cachedInput: 500_000,
};

test("published DeepSeek estimates span off-peak and peak billing, using provider cache counts", () => {
  for (const model of [
    "deepseek-flash",
    "deepseek-v4-flash",
    "deepseek-v4-flash-vision-exp",
    "deepseek-chat",
    "deepseek-reasoner",
  ]) {
    assert.deepEqual(estimateRequestCost(usage, { ...official, model }), {
      min: 0.3765,
      max: 0.753,
      source: "deepseek-published",
    });
  }
  assert.deepEqual(
    estimateRequestCost(usage, { ...official, model: "deepseek-v4-pro" }),
    {
      min: 1.331,
      max: 2.662,
      source: "deepseek-published",
    },
  );
});

test("unknown cache usage expands the published cost range instead of guessing", () => {
  const result = estimateRequestCost(
    { ...usage, cachedInput: undefined },
    official,
  );
  assert.equal(result?.min, 0.303);
  assert.equal(result?.max, 0.9);
});

test("explicit prices override published estimates; incomplete or unknown price configurations stay unknown", () => {
  assert.deepEqual(
    estimateRequestCost(usage, {
      ...official,
      pricing: {
        inputPerMillion: 2,
        cachedInputPerMillion: 0.5,
        outputPerMillion: 4,
      },
    }),
    { min: 3.25, max: 3.25, source: "configured" },
  );
  assert.deepEqual(
    estimateRequestCost(usage, {
      ...official,
      pricing: { inputPerMillion: 0, outputPerMillion: 0 },
    }),
    { min: 0, max: 0, source: "configured" },
  );
  assert.equal(
    estimateRequestCost(usage, {
      ...official,
      pricing: { inputPerMillion: 2 },
    }),
    undefined,
  );
  assert.equal(
    estimateRequestCost(usage, { ...official, model: "unknown" }),
    undefined,
  );
  assert.equal(
    estimateRequestCost(usage, { ...official, model: "constructor" }),
    undefined,
  );
  assert.equal(
    estimateRequestCost(usage, {
      ...official,
      endpoint: "https://proxy.example/v1",
    }),
    undefined,
  );
  assert.equal(estimateRequestCost(undefined, official), undefined);
  assert.equal(
    estimateRequestCost(usage, {
      ...official,
      pricing: { inputPerMillion: undefined, outputPerMillion: undefined },
    })?.source,
    "deepseek-published",
  );
});

test("cost formatting distinguishes unknown, zero, small charges and ranges", () => {
  assert.equal(formatCost(undefined), "Unavailable");
  assert.equal(formatCost({ min: 0, max: 0 }), "$0.000000");
  assert.equal(formatCost({ min: 0.0000002, max: 0.0000003 }), "< $0.000001");
  assert.equal(
    formatCost({ min: 0.00001, max: 0.00002 }),
    "$0.000010–$0.000020",
  );
});
