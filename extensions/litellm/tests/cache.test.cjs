const assert = require("node:assert/strict");
const { test } = require("node:test");
const loadSource = require("./load-source.cjs");
const { BUDGET_MAX_AGE, createUsageCache, usageRefreshInterval } = loadSource("src/lib/cache.ts");
const config = { baseUrl: "https://gateway.example", apiKey: "test-key" };

function setup(t) {
  const storage = new Map();
  const cache = createUsageCache(storage);
  let now = 1_000_000;
  t.mock.method(Date, "now", () => now);
  const identity = cache.activate(config);
  return { cache, storage, identity, advance: (ms) => (now += ms) };
}

test("budget stays fresh for 24h, then serves stale data until revalidation completes", async (t) => {
  const { cache, identity, advance } = setup(t);
  let calls = 0;
  const fetcher = async () => ({ maxBudget: ++calls * 100 });
  await cache.load(identity, "budget", BUDGET_MAX_AGE, fetcher);
  advance(BUDGET_MAX_AGE - 1);
  await cache.load(identity, "budget", BUDGET_MAX_AGE, fetcher);
  assert.equal(calls, 1);
  const stale = cache.read(identity, "budget");

  advance(1);
  let finish;
  const revalidation = cache.load(
    identity,
    "budget",
    BUDGET_MAX_AGE,
    () => new Promise((resolve) => (finish = resolve)),
  );
  assert.deepEqual(cache.read(identity, "budget"), stale);
  finish({ maxBudget: 200 });
  await revalidation;
  assert.equal(cache.read(identity, "budget").data.maxBudget, 200);
  assert.ok(cache.read(identity, "budget").fetchedAt > stale.fetchedAt);
});

test("failed revalidation preserves the last successful data and timestamp", async (t) => {
  const { cache, identity, advance } = setup(t);
  await cache.load(identity, "budget", BUDGET_MAX_AGE, async () => ({ maxBudget: 1200 }));
  const cached = cache.read(identity, "budget");
  advance(BUDGET_MAX_AGE);
  await assert.rejects(
    cache.load(identity, "budget", BUDGET_MAX_AGE, async () => {
      throw new Error("offline");
    }),
  );
  assert.deepEqual(cache.read(identity, "budget"), cached);
});

test("manual refresh bypasses a fresh budget cache", async (t) => {
  const { cache, identity } = setup(t);
  await cache.load(identity, "budget", BUDGET_MAX_AGE, async () => 100);
  await cache.load(identity, "budget", BUDGET_MAX_AGE, async () => 200, true);
  assert.equal(cache.read(identity, "budget").data, 200);
});

test("credential changes clear usage and budget, including when switching back", async (t) => {
  const { cache, storage, identity } = setup(t);
  await cache.load(identity, "budget", BUDGET_MAX_AGE, async () => 100);
  await cache.load(identity, "activity:2026-09-01:2026-09-30", 60_000, async () => 50);
  assert.equal(cache.activate({ ...config, baseUrl: `${config.baseUrl}/` }), identity);
  assert.equal(cache.read(identity, "budget").data, 100);

  const newIdentity = cache.activate({ ...config, apiKey: "replacement-key" });
  assert.notEqual(newIdentity, identity);
  assert.equal(cache.read(newIdentity, "budget"), undefined);
  assert.equal(cache.read(identity, "activity:2026-09-01:2026-09-30"), undefined);
  assert.equal(cache.read(cache.activate(config), "budget"), undefined);
  assert.ok(!JSON.stringify([...storage]).includes(config.apiKey));
  assert.notEqual(cache.activate({ ...config, baseUrl: "https://other.example" }), identity);
});

test("in-flight requests for an old key cannot overwrite the new account's cache", async (t) => {
  const { cache, identity } = setup(t);
  let finish;
  const oldRequest = cache.load(identity, "budget", BUDGET_MAX_AGE, () => new Promise((resolve) => (finish = resolve)));
  const newIdentity = cache.activate({ ...config, apiKey: "replacement-key" });
  await cache.load(newIdentity, "budget", BUDGET_MAX_AGE, async () => 200);
  finish(100);
  await oldRequest;
  assert.equal(cache.read(newIdentity, "budget").data, 200);
});

test("concurrent requests share one in-flight fetch", async (t) => {
  const { cache, identity } = setup(t);
  let finish;
  const first = cache.load(identity, "budget", BUDGET_MAX_AGE, () => new Promise((resolve) => (finish = resolve)));
  const second = cache.load(identity, "budget", BUDGET_MAX_AGE, async () => assert.fail("duplicate fetch"));
  finish(1200);
  await Promise.all([first, second]);
  assert.equal(cache.read(identity, "budget").data, 1200);
});

for (const interval of ["1m", "5m", "15m"]) {
  test(`usage respects ${interval} without refreshing a fresh budget`, async (t) => {
    const { cache, identity, advance } = setup(t);
    const maxAge = usageRefreshInterval(interval);
    let calls = 0;
    await cache.load(identity, "budget", BUDGET_MAX_AGE, async () => 1200);
    const fetcher = async () => ++calls;
    await cache.load(identity, "activity", maxAge, fetcher);
    advance(maxAge - 1);
    await cache.load(identity, "activity", maxAge, fetcher);
    assert.equal(calls, 1);
    advance(1);
    await cache.load(identity, "activity", maxAge, fetcher);
    assert.equal(calls, 2);
    await cache.load(identity, "budget", BUDGET_MAX_AGE, async () => assert.fail("budget refetched"));
    // A new day's query never displays the previous day's totals.
    assert.equal(cache.read(identity, "activity:new-day"), undefined);
  });
}

test("a malformed cache entry is a cache miss", async (t) => {
  const { cache, storage, identity } = setup(t);
  storage.set("budget", "{partial");
  assert.equal(cache.read(identity, "budget"), undefined);
  await cache.load(identity, "budget", BUDGET_MAX_AGE, async () => 1200);
  assert.equal(cache.read(identity, "budget").data, 1200);
});
