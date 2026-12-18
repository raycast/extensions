import assert from "node:assert/strict";
import test from "node:test";

import {
  cacheReadTtl,
  hashAuthKey,
  hashAccountAuthKeys,
  isPayloadFresh,
  hasLastingFailure,
  nextCheckAt,
  parseAttempt,
  parseCachedPayload,
  recordAttempt,
  refreshOutcome,
} from "./usage-cache.ts";

const NOW = 1_750_000_000_000;

function payload(overrides: Record<string, unknown> = {}) {
  return {
    usage: { plan: "pro" },
    error: null,
    timestamp: NOW - 1000,
    authHash: hashAuthKey("token-a"),
    ...overrides,
  };
}

test("parseCachedPayload returns the payload for a well-formed entry", () => {
  const parsed = parseCachedPayload(JSON.stringify(payload()));
  assert.deepEqual(parsed, payload());
});

test("parseCachedPayload treats a missing entry as a cache miss", () => {
  assert.equal(parseCachedPayload(undefined), undefined);
});

test("parseCachedPayload reports malformed JSON without logging cached content", () => {
  const originalConsoleError = console.error;
  const calls: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    calls.push(args);
  };

  try {
    assert.equal(parseCachedPayload("{not json"), undefined);
  } finally {
    console.error = originalConsoleError;
  }

  assert.deepEqual(calls, [["Model Usage ignored a malformed cache entry."]]);
});

test("parseCachedPayload treats non-object and legacy bare-timestamp entries as cache misses", () => {
  assert.equal(parseCachedPayload("1750000000000"), undefined);
  assert.equal(parseCachedPayload(JSON.stringify(null)), undefined);
  assert.equal(parseCachedPayload(JSON.stringify([1, 2])), undefined);
});

test("parseCachedPayload rejects entries missing required fields", () => {
  assert.equal(parseCachedPayload(JSON.stringify({ usage: {}, error: null })), undefined);
  assert.equal(
    parseCachedPayload(JSON.stringify({ usage: {}, error: null, timestamp: "soon", authHash: "" })),
    undefined,
  );
  assert.equal(parseCachedPayload(JSON.stringify({ usage: {}, error: null, timestamp: NOW })), undefined);
  assert.equal(parseCachedPayload(JSON.stringify({ error: null, timestamp: NOW, authHash: "" })), undefined);
  assert.equal(parseCachedPayload(JSON.stringify({ usage: {}, timestamp: NOW, authHash: "" })), undefined);
});

test("invalid timestamps cannot keep a cache entry fresh", () => {
  const raw = JSON.stringify(payload());
  assert.equal(parseCachedPayload(raw.replace(String(NOW - 1000), "1e999")), undefined);
  assert.equal(parseCachedPayload(JSON.stringify(payload({ timestamp: -1 }))), undefined);
  const future = payload({ timestamp: NOW + 1 });
  assert.equal(isPayloadFresh(future, NOW, 180_000, future.authHash), false);
});

test("isPayloadFresh accepts a recent successful payload with matching auth", () => {
  assert.equal(isPayloadFresh(payload(), NOW, 180_000, hashAuthKey("token-a")), true);
});

test("isPayloadFresh rejects payloads past the TTL", () => {
  assert.equal(isPayloadFresh(payload({ timestamp: NOW - 180_001 }), NOW, 180_000, hashAuthKey("token-a")), false);
});

test("isPayloadFresh rejects everything when the TTL is zero (caching disabled)", () => {
  assert.equal(isPayloadFresh(payload({ timestamp: NOW }), NOW, 0, hashAuthKey("token-a")), false);
});

test("isPayloadFresh rejects payloads recorded under different auth material", () => {
  assert.equal(isPayloadFresh(payload(), NOW, 180_000, hashAuthKey("token-b")), false);
});

test("isPayloadFresh rejects error payloads so failures are retried", () => {
  const failed = payload({ usage: null, error: { type: "network_error", message: "boom" } });
  assert.equal(isPayloadFresh(failed, NOW, 180_000, hashAuthKey("token-a")), false);
});

test("hashAuthKey is deterministic and does not leak the material", () => {
  assert.equal(hashAuthKey("secret-token"), hashAuthKey("secret-token"));
  assert.notEqual(hashAuthKey("secret-token"), hashAuthKey("other-token"));
  assert.doesNotMatch(hashAuthKey("secret-token"), /secret-token/);
  assert.match(hashAuthKey("secret-token"), /^[0-9a-f]{64}$/);
});

test("hashAccountAuthKeys lets providers include account scope in cache identity", () => {
  const first = hashAccountAuthKeys([{ token: "shared-token", accountId: "acct_a" }], (account) =>
    [account.token, account.accountId].join("\n"),
  );
  const second = hashAccountAuthKeys([{ token: "shared-token", accountId: "acct_b" }], (account) =>
    [account.token, account.accountId].join("\n"),
  );
  assert.notEqual(first, second);
});

test("hashAccountAuthKeys preserves token-only identity by default", () => {
  assert.equal(
    hashAccountAuthKeys([{ token: "shared-token", label: "Work" }]),
    hashAccountAuthKeys([{ token: "shared-token", label: "Home" }]),
  );
});

test("account hashes remain compatible with saved Model Usage snapshots", () => {
  const accounts = [{ token: "work" }, { token: "home" }];
  assert.equal(hashAccountAuthKeys(accounts), hashAuthKey("work\nhome"));
  assert.equal(hashAccountAuthKeys([]), hashAuthKey(""));
});

test("view reuses old cache while background refresh respects its configured interval", () => {
  const old = payload({ timestamp: NOW - 600_000 });
  assert.equal(isPayloadFresh(old, NOW, cacheReadTtl(60_000, false), old.authHash), true);
  assert.equal(isPayloadFresh(old, NOW, cacheReadTtl(60_000, true), old.authHash), false);
  assert.equal(isPayloadFresh(old, NOW, cacheReadTtl(900_000, true), old.authHash), true);
  assert.equal(isPayloadFresh(old, NOW, cacheReadTtl(60_000, false), "changed"), false);
});

test("invalid background intervals fall back to one minute", () => {
  for (const interval of [NaN, Infinity, 0, -1, 1000]) {
    assert.equal(cacheReadTtl(interval, true), 60_000);
  }
});

test("an expired sign-in is a lasting failure; a rate limit or network blip only passes", () => {
  const err = (type: string) => ({ type, message: "" });
  const single = (type: string) => ({ usage: null, error: err(type) });
  const rows = (...types: (string | null)[]) => ({
    usage: types.map((type) => ({ usage: null, error: type ? err(type) : null })),
    error: null,
  });
  assert.equal(hasLastingFailure(single("unauthorized")), true);
  assert.equal(hasLastingFailure(single("rate_limited")), false);
  assert.equal(hasLastingFailure(single("not_configured")), false);
  assert.equal(hasLastingFailure(rows(null, "missing_scope")), true);
});

test("refreshOutcome reports a failure, else numbers a rate limit held back, and says when an agent still is not set up", () => {
  const err = (type: string) => ({ type, message: `${type} message` });
  assert.deepEqual(refreshOutcome(undefined), {});
  assert.deepEqual(refreshOutcome({ usage: { plan: "pro" }, error: null, timestamp: NOW }), {});
  assert.deepEqual(refreshOutcome({ usage: null, error: err("not_configured"), timestamp: NOW }), {
    notConfigured: true,
  });
  assert.deepEqual(
    refreshOutcome({ usage: [{ usage: null, error: err("not_configured") }], error: null, timestamp: NOW }),
    {
      notConfigured: true,
    },
  );
  assert.deepEqual(refreshOutcome({ usage: null, error: err("unauthorized"), timestamp: NOW }), {
    error: err("unauthorized"),
  });
  assert.deepEqual(
    refreshOutcome({ usage: { plan: "pro" }, error: null, heldBack: err("rate_limited"), timestamp: NOW }),
    {
      heldBack: { ...err("rate_limited"), since: NOW },
    },
  );
  const rows = [
    { usage: { plan: "max" }, error: null, heldBack: err("network_error") },
    { usage: null, error: err("not_configured") },
  ];
  assert.deepEqual(refreshOutcome({ usage: rows, error: null, timestamp: NOW }), {
    heldBack: { ...err("network_error"), since: NOW },
  });
  assert.deepEqual(
    refreshOutcome({ usage: [...rows, { usage: null, error: err("missing_scope") }], error: null, timestamp: NOW }),
    {
      error: err("missing_scope"),
    },
  );
});

test("nextCheckAt waits an interval, backs off after failures and honours Retry-After", () => {
  const interval = 3 * 60_000;
  assert.equal(nextCheckAt({ at: 0, failures: 0 }, interval), interval);
  assert.equal(nextCheckAt({ at: 0, failures: 1 }, interval), 5 * 60_000);
  assert.equal(nextCheckAt({ at: 0, failures: 3 }, interval), 20 * 60_000);
  assert.equal(nextCheckAt({ at: 0, failures: 12 }, interval), 60 * 60_000);
  assert.equal(nextCheckAt({ at: 0, failures: 0, retryAt: 30 * 60_000 }, interval), 30 * 60_000);
});

test("recordAttempt counts failures per sign-in and keeps the provider's retry time", () => {
  const failed = { usage: null, error: { type: "rate_limited", message: "", retryAt: 9_000 } };
  const first = recordAttempt(undefined, failed, "a", 1_000);
  assert.deepEqual(first, { at: 1_000, failures: 1, retryAt: 9_000, authHash: "a" });
  assert.equal(recordAttempt(first, failed, "a", 2_000).failures, 2);
  assert.equal(recordAttempt(first, failed, "b", 2_000).failures, 1);
  assert.equal(recordAttempt(first, { usage: {}, error: null }, "a", 3_000).failures, 0);
  const notSetUp = { usage: null, error: { type: "not_configured", message: "" } };
  assert.equal(recordAttempt(first, notSetUp, "a", 3_000).failures, 0);
  const rows = { usage: [{ error: null }, { error: { type: "server_error", message: "" } }], error: null };
  assert.equal(recordAttempt(undefined, rows, "a", 3_000).failures, 1);
});

test("parseAttempt reads both the old timestamp and the new record", () => {
  assert.deepEqual(parseAttempt("1234"), { at: 1234, failures: 0 });
  assert.deepEqual(parseAttempt(JSON.stringify({ at: 5, failures: 2, retryAt: 9, authHash: "x" })), {
    at: 5,
    failures: 2,
    retryAt: 9,
    authHash: "x",
  });
  assert.equal(parseAttempt("garbage"), undefined);
});
