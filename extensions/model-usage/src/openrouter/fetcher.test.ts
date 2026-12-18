import assert from "node:assert/strict";
import test from "node:test";

import {
  fetchOpenRouterUsage,
  getOpenRouterKeyKind,
  getOpenRouterLimitResetTime,
  parseOpenRouterCredits,
  parseOpenRouterKey,
} from "./fetcher.ts";

const KEY_URL = "https://openrouter.ai/api/v1/key";
const CREDITS_URL = "https://openrouter.ai/api/v1/credits";

const CREDITS_BODY = { data: { total_credits: 50, total_usage: 20 } };
const STANDARD_KEY_BODY = {
  data: { label: "sk-or", limit: 10, limit_remaining: 4, usage: 6, is_management_key: false, limit_reset: "daily" },
};
const MANAGEMENT_KEY_BODY = {
  data: { label: "mgmt", limit: null, limit_remaining: null, usage: 0, is_management_key: true },
};

/** Answers each endpoint with its own response and records the order they were asked in. */
function mockEndpoints(t: test.TestContext, responses: Record<string, () => Response>): { calls: string[] } {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const respond = responses[url];
    if (!respond) throw new Error(`unexpected request to ${url}`);
    return respond();
  });
  return { calls };
}

test("parseOpenRouterCredits derives the remaining balance from the account ledger", () => {
  const result = parseOpenRouterCredits({ data: { total_credits: 100.5, total_usage: 25.75 } });

  assert.deepEqual(result, {
    usage: {
      source: "account",
      totalCredits: 100.5,
      totalUsage: 25.75,
      remaining: 74.75,
    },
    error: null,
  });
});

test("parseOpenRouterCredits rejects a response without credit data", () => {
  assert.equal(parseOpenRouterCredits({}).error?.type, "parse_error");
  assert.equal(parseOpenRouterCredits(null).error?.type, "parse_error");
});

test("parseOpenRouterCredits rejects non-numeric credit values", () => {
  const result = parseOpenRouterCredits({ data: { total_credits: "100", total_usage: 1 } });

  assert.equal(result.usage, null);
  assert.equal(result.error?.type, "parse_error");
});

test("parseOpenRouterKey reports the key's own spending cap", () => {
  const result = parseOpenRouterKey({
    data: {
      label: "raycast",
      limit: 20,
      limit_remaining: 12.5,
      usage: 7.5,
      is_free_tier: false,
    },
  });

  assert.deepEqual(result, {
    usage: {
      source: "key",
      totalCredits: 20,
      totalUsage: 7.5,
      remaining: 12.5,
      label: "raycast",
      isFreeTier: false,
    },
    error: null,
  });
});

test("parseOpenRouterKey falls back to limit minus usage when limit_remaining is absent", () => {
  const result = parseOpenRouterKey({ data: { limit: 20, usage: 7.5 } });

  assert.equal(result.usage?.remaining, 12.5);
  assert.equal(result.usage?.label, undefined);
});

test("parseOpenRouterKey treats an uncapped key as having no remainder", () => {
  const result = parseOpenRouterKey({ data: { label: "sk-or", limit: null, limit_remaining: null, usage: 3 } });

  assert.deepEqual(result.usage, {
    source: "key",
    totalCredits: null,
    totalUsage: 3,
    remaining: null,
    label: "sk-or",
    isFreeTier: undefined,
  });
});

test("parseOpenRouterKey rejects malformed key values", () => {
  assert.equal(parseOpenRouterKey({ data: { usage: "3" } }).error?.type, "parse_error");
  assert.equal(parseOpenRouterKey({ data: { usage: 3, limit: "20" } }).error?.type, "parse_error");
  assert.equal(parseOpenRouterKey({}).error?.type, "parse_error");
});

test("parseOpenRouterCredits shows an overspent account as a zero balance", () => {
  assert.equal(parseOpenRouterCredits({ data: { total_credits: 10, total_usage: 12.5 } }).usage?.remaining, 0);
});

test("parseOpenRouterKey reads the limit reset period and the key's spend per period", () => {
  const result = parseOpenRouterKey({
    data: {
      limit: 20,
      limit_remaining: 5,
      usage: 15,
      limit_reset: "weekly",
      usage_daily: 1.5,
      usage_weekly: 4,
      usage_monthly: -1,
    },
  });

  assert.equal(result.usage?.limitReset, "weekly");
  assert.deepEqual(result.usage?.spend, { daily: 1.5, weekly: 4, monthly: 0 });
});

test("parseOpenRouterKey ignores an unknown reset period and a partial spend set", () => {
  const result = parseOpenRouterKey({ data: { limit: 20, usage: 1, limit_reset: "hourly", usage_daily: 1 } });

  assert.equal(result.usage?.limitReset, undefined);
  assert.equal(result.usage?.spend, undefined);
});

test("parseOpenRouterKey clamps a negative remainder at zero", () => {
  assert.equal(parseOpenRouterKey({ data: { limit: 10, limit_remaining: -2, usage: 12 } }).usage?.remaining, 0);
  assert.equal(parseOpenRouterKey({ data: { limit: 10, usage: 12 } }).usage?.remaining, 0);
});

test("getOpenRouterLimitResetTime resets at the next UTC midnight, Monday and first of the month", () => {
  // Wednesday 2026-12-16 15:30 UTC.
  const now = Date.parse("2026-12-16T15:30:00Z");
  assert.equal(getOpenRouterLimitResetTime("daily", now), "2026-12-17T00:00:00.000Z");
  assert.equal(getOpenRouterLimitResetTime("weekly", now), "2026-12-21T00:00:00.000Z");
  assert.equal(getOpenRouterLimitResetTime("monthly", now), "2027-01-01T00:00:00.000Z");
  // A Monday waits a full week; a Sunday a day.
  assert.equal(getOpenRouterLimitResetTime("weekly", Date.parse("2026-12-21T00:00:00Z")), "2026-12-28T00:00:00.000Z");
  assert.equal(getOpenRouterLimitResetTime("weekly", Date.parse("2026-12-20T23:59:00Z")), "2026-12-21T00:00:00.000Z");
});

test("getOpenRouterKeyKind accepts either management flag", () => {
  assert.equal(getOpenRouterKeyKind({ data: { is_management_key: true } }), "management");
  assert.equal(getOpenRouterKeyKind({ data: { is_provisioning_key: true } }), "management");
  assert.equal(getOpenRouterKeyKind({ data: { is_management_key: false } }), "standard");
  assert.equal(getOpenRouterKeyKind({ data: {} }), "unknown");
  assert.equal(getOpenRouterKeyKind(null), "unknown");
});

test("fetchOpenRouterUsage reads only /key for a standard key", async (t) => {
  const { calls } = mockEndpoints(t, { [KEY_URL]: () => Response.json(STANDARD_KEY_BODY) });

  const result = await fetchOpenRouterUsage("sk-test");

  assert.deepEqual(calls, [KEY_URL]);
  assert.equal(result.usage?.source, "key");
  assert.equal(result.usage?.limitReset, "daily");
});

test("fetchOpenRouterUsage reads the account balance from /credits for a management key", async (t) => {
  const { calls } = mockEndpoints(t, {
    [KEY_URL]: () => Response.json(MANAGEMENT_KEY_BODY),
    [CREDITS_URL]: () => Response.json(CREDITS_BODY),
  });

  const result = await fetchOpenRouterUsage("sk-test");

  assert.deepEqual(calls, [KEY_URL, CREDITS_URL]);
  assert.deepEqual(result.usage, { source: "account", totalCredits: 50, totalUsage: 20, remaining: 30 });
});

test("fetchOpenRouterUsage shows a workspace-scoped management key without a balance", async (t) => {
  mockEndpoints(t, {
    [KEY_URL]: () =>
      Response.json({ data: { ...MANAGEMENT_KEY_BODY.data, usage_daily: 0, usage_weekly: 0, usage_monthly: 0 } }),
    [CREDITS_URL]: () => Response.json({ error: { message: "forbidden" } }, { status: 403 }),
  });

  const result = await fetchOpenRouterUsage("sk-test");

  assert.equal(result.error, null);
  assert.equal(result.usage?.source, "key");
  assert.equal(result.usage?.remaining, null);
  assert.equal(result.usage?.spend, undefined);
});

for (const status of [429, 500, 503]) {
  test(`fetchOpenRouterUsage surfaces a ${status} from /credits for a management key`, async (t) => {
    mockEndpoints(t, {
      [KEY_URL]: () => Response.json(MANAGEMENT_KEY_BODY),
      [CREDITS_URL]: () => new Response("{}", { status }),
    });

    const result = await fetchOpenRouterUsage("sk-test");

    assert.equal(result.usage, null);
    assert.equal(result.error?.type, status === 429 ? "rate_limited" : "server_error");
  });

  test(`fetchOpenRouterUsage doesn't fall back to /credits on a ${status} from /key`, async (t) => {
    const { calls } = mockEndpoints(t, {
      [KEY_URL]: () => new Response("{}", { status }),
      [CREDITS_URL]: () => Response.json(CREDITS_BODY),
    });

    const result = await fetchOpenRouterUsage("sk-test");

    assert.deepEqual(calls, [KEY_URL]);
    assert.equal(result.usage, null);
    assert.equal(result.error?.type, status === 429 ? "rate_limited" : "server_error");
  });
}

test("fetchOpenRouterUsage doesn't fall back to /credits on a network failure", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    calls.push(String(input));
    throw new TypeError("fetch failed");
  });

  const result = await fetchOpenRouterUsage("sk-test");

  assert.deepEqual(calls, [KEY_URL]);
  assert.equal(result.error?.type, "network_error");
});

test("fetchOpenRouterUsage doesn't fall back on a 403 that is a rate limit", async (t) => {
  const { calls } = mockEndpoints(t, {
    [KEY_URL]: () => new Response("{}", { status: 403, headers: { "retry-after": "30" } }),
    [CREDITS_URL]: () => Response.json(CREDITS_BODY),
  });

  const result = await fetchOpenRouterUsage("sk-test");

  assert.deepEqual(calls, [KEY_URL]);
  assert.equal(result.error?.type, "rate_limited");
});

test("fetchOpenRouterUsage tries /credits when /key refuses the key", async (t) => {
  const { calls } = mockEndpoints(t, {
    [KEY_URL]: () => new Response("{}", { status: 403 }),
    [CREDITS_URL]: () => Response.json(CREDITS_BODY),
  });

  const result = await fetchOpenRouterUsage("sk-test");

  assert.deepEqual(calls, [KEY_URL, CREDITS_URL]);
  assert.equal(result.usage?.source, "account");
});

test("fetchOpenRouterUsage reports a key both endpoints refuse as unauthorized", async (t) => {
  mockEndpoints(t, {
    [KEY_URL]: () => new Response("{}", { status: 401 }),
    [CREDITS_URL]: () => new Response("{}", { status: 401 }),
  });

  assert.equal((await fetchOpenRouterUsage("sk-test")).error?.type, "unauthorized");
});

test("fetchOpenRouterUsage without a key-kind flag prefers /credits and falls back to the key on 401/403", async (t) => {
  const unflagged = { data: { limit: 10, limit_remaining: 4, usage: 6 } };
  const credits = { status: 200 };
  const { calls } = mockEndpoints(t, {
    [KEY_URL]: () => Response.json(unflagged),
    [CREDITS_URL]: () =>
      credits.status === 200 ? Response.json(CREDITS_BODY) : new Response("{}", { status: credits.status }),
  });

  assert.equal((await fetchOpenRouterUsage("sk-test")).usage?.source, "account");

  credits.status = 403;
  assert.equal((await fetchOpenRouterUsage("sk-test")).usage?.source, "key");

  credits.status = 502;
  const failed = await fetchOpenRouterUsage("sk-test");
  assert.equal(failed.usage, null);
  assert.equal(failed.error?.type, "server_error");
  assert.deepEqual(calls, [KEY_URL, CREDITS_URL, KEY_URL, CREDITS_URL, KEY_URL, CREDITS_URL]);
});

test("a recurring cap without a remainder uses only spend in the matching period", () => {
  const data = { limit_reset: "daily", usage: 100, limit: 10 };
  assert.equal(parseOpenRouterKey({ data }).usage?.remaining, null);
  assert.equal(parseOpenRouterKey({ data: { ...data, usage_daily: 2 } }).usage?.remaining, 8);
  assert.equal(parseOpenRouterKey({ data: { ...data, usage_daily: 2, limit_remaining: 3 } }).usage?.remaining, 3);
});
