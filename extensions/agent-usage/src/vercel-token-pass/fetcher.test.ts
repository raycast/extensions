import assert from "node:assert/strict";
import test from "node:test";

import { parseVercelTokenPassCredits } from "./fetcher.ts";

test("parses the monthly allowance and the 5-hour window from a Token Pass payload", () => {
  const result = parseVercelTokenPassCredits({
    balance: "95.50",
    token_pass: {
      granted: "5",
      remaining: "4.9995",
      resets_at: "2027-01-18T08:00:00.000Z",
      window: {
        limit: "1",
        used: "0.0005",
        started_at: "2026-12-19T07:00:00.000Z",
        resets_at: "2026-12-19T12:00:00.000Z",
      },
    },
    total_used: "0.0005",
  });

  assert.equal(result.error, null);
  assert.ok(result.usage);
  assert.equal(result.usage.remaining, 4.9995);
  assert.equal(result.usage.granted, 5);
  assert.ok(Math.abs((result.usage.percentageRemaining ?? 0) - 99.99) < 1e-9);
  assert.equal(result.usage.resetsAt, "2027-01-18T08:00:00.000Z");
  assert.equal(result.usage.window?.limit, 1);
  assert.equal(result.usage.window?.used, 0.0005);
  assert.ok(Math.abs((result.usage.window?.percentageRemaining ?? 0) - 99.95) < 1e-9);
  assert.equal(result.usage.window?.startedAt, "2026-12-19T07:00:00.000Z");
  assert.equal(result.usage.window?.resetsAt, "2026-12-19T12:00:00.000Z");
});

test("ignores AI Gateway credits and lifetime spend, considering only Token Pass", () => {
  const pass = {
    granted: "5",
    remaining: "2.50",
    resets_at: "2027-01-18T08:00:00.000Z",
    window: null,
  };
  const first = parseVercelTokenPassCredits({ balance: "0", total_used: "0", token_pass: pass });
  const second = parseVercelTokenPassCredits({ balance: "500.00", total_used: "999.00", token_pass: pass });

  assert.deepEqual(first, second);
  assert.ok(first.usage);
  assert.equal(first.usage.remaining, 2.5);
  assert.equal(first.usage.percentageRemaining, 50);
});

test("parses Token Pass Plus with a null 5-hour window", () => {
  const result = parseVercelTokenPassCredits({
    token_pass: {
      granted: "20",
      remaining: "18",
      resets_at: "2027-01-18T08:00:00.000Z",
      window: null,
    },
  });

  assert.equal(result.error, null);
  assert.ok(result.usage);
  assert.equal(result.usage.granted, 20);
  assert.equal(result.usage.percentageRemaining, 90);
  assert.equal(result.usage.window, null);
});

test("falls back to amounts when the legacy payload omits granted", () => {
  const result = parseVercelTokenPassCredits({
    token_pass: {
      remaining: "12.34",
      resets_at: "2027-01-18T08:00:00.000Z",
      window: {
        limit: "4",
        used: "1",
        started_at: null,
        resets_at: null,
      },
    },
  });

  assert.equal(result.error, null);
  assert.ok(result.usage);
  assert.equal(result.usage.remaining, 12.34);
  assert.equal(result.usage.granted, null);
  assert.equal(result.usage.percentageRemaining, null);
  assert.equal(result.usage.window?.percentageRemaining, 75);
  assert.equal(result.usage.window?.startedAt, null);
  assert.equal(result.usage.window?.resetsAt, null);
});

test("accepts numeric amounts and clamps exhausted windows to zero percent", () => {
  const result = parseVercelTokenPassCredits({
    token_pass: {
      granted: 5,
      remaining: 0,
      resets_at: "2027-01-18T08:00:00.000Z",
      window: { limit: 1, used: 2, started_at: null, resets_at: null },
    },
  });

  assert.equal(result.error, null);
  assert.ok(result.usage);
  assert.equal(result.usage.percentageRemaining, 0);
  assert.equal(result.usage.window?.percentageRemaining, 0);
});

test("reports no_token_pass when the team has no active Token Pass", () => {
  for (const payload of [
    { balance: "10", total_used: "1", token_pass: null },
    { balance: "10", total_used: "1" },
  ]) {
    const result = parseVercelTokenPassCredits(payload);
    assert.equal(result.usage, null);
    assert.equal(result.error?.type, "no_token_pass");
  }
});

test("reports unavailable when Vercel cannot read the Token Pass balance", () => {
  const result = parseVercelTokenPassCredits({
    token_pass: { remaining: null, granted: "5", resets_at: "2027-01-18T08:00:00.000Z", window: null },
  });
  assert.equal(result.usage, null);
  assert.equal(result.error?.type, "unavailable");
});

test("rejects malformed Token Pass payloads instead of fabricating zero", () => {
  const malformed = [
    null,
    "nope",
    { token_pass: "nope" },
    { token_pass: { remaining: "abc" } },
    { token_pass: { remaining: "-1" } },
    { token_pass: { remaining: "1", granted: "abc" } },
    { token_pass: { remaining: "1", resets_at: "not-a-date" } },
    { token_pass: { remaining: "1", window: "nope" } },
    { token_pass: { remaining: "1", window: { limit: "1" } } },
  ];
  for (const payload of malformed) {
    const result = parseVercelTokenPassCredits(payload);
    assert.equal(result.usage, null, JSON.stringify(payload));
    assert.equal(result.error?.type, "parse_error", JSON.stringify(payload));
  }
});
