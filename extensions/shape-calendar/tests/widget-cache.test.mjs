import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WidgetCache, WidgetDiskStore } from "../src/widget-cache.ts";

function setup() {
  let time = 1_000_000;
  const records = new Map();
  const store = {
    withLock: async (operation) => operation(),
    get: (key) => records.get(key),
    set: (key, value) => records.set(key, value),
  };
  return {
    worker: () => new WidgetCache(store, () => time),
    advance: (ms) => {
      time += ms;
    },
  };
}
const request = { key: "training", date: "2026-12-03", ttlMs: 30_000 };
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("workers share results for thirty seconds then fetch fresh data", async () => {
  const { worker, advance } = setup();
  let calls = 0;
  const load = async () => ++calls;
  assert.equal(await worker().get({ ...request, load }), 1);
  advance(29_000);
  assert.equal(await worker().get({ ...request, load }), 1);
  advance(1_000);
  assert.equal(await worker().get({ ...request, load }), 2);
});

test("manual refresh bypasses the TTL immediately", async () => {
  const { worker } = setup();
  let calls = 0;
  const load = async () => ++calls;
  assert.equal(await worker().get({ ...request, load }), 1);
  assert.equal(await worker().get({ ...request, load, force: true }), 2);
});

test("fresh command results replace missing readiness across workers without a fetch", async () => {
  const { worker } = setup();
  const widget = worker();
  await widget.get({ ...request, load: async () => ({ readiness: null }) });
  const before = widget.peek(request.key, request.date);
  await worker().publish(
    request.key,
    request.date,
    { readiness: 44 },
    request.ttlMs,
  );
  const after = widget.peek(request.key, request.date);
  assert.deepEqual(after.value, { readiness: 44 });
  assert.notEqual(after.revision, before.revision);
  assert.deepEqual(
    await widget.get({
      ...request,
      load: async () => assert.fail("must reuse command result"),
    }),
    { readiness: 44 },
  );
});

test("an older in-flight widget response cannot overwrite a command's new result", async () => {
  const { worker } = setup();
  const pending = deferred();
  const started = deferred();
  const cache = worker();
  const result = cache.get({
    ...request,
    load: () => {
      started.resolve();
      return pending.promise;
    },
  });
  await started.promise;
  await worker().publish(request.key, request.date, "new", request.ttlMs);
  pending.resolve("old");
  assert.equal(await result, "new");
  assert.equal(cache.peek(request.key, request.date).value, "new");
});

test("a failed older widget request cannot replace a command's successful result", async () => {
  const { worker } = setup();
  const pending = deferred();
  const started = deferred();
  const cache = worker();
  const result = cache.get({
    ...request,
    load: () => {
      started.resolve();
      return pending.promise;
    },
  });
  await started.promise;
  await worker().publish(request.key, request.date, "new", request.ttlMs);
  pending.reject(new Error("old request failed"));
  assert.equal(await result, "new");
  assert.equal(cache.peek(request.key, request.date).error, undefined);
});

test("failures retain the last value but do not delay manual retries or other sources", async () => {
  const { worker } = setup();
  const cache = worker();
  await cache.get({ ...request, load: async () => "last good value" });
  await assert.rejects(
    cache.get({
      ...request,
      force: true,
      load: async () => {
        throw new Error("offline");
      },
    }),
    /offline/,
  );
  assert.equal(cache.peek(request.key, request.date).value, "last good value");
  assert.equal(
    await cache.get({ ...request, key: "health", load: async () => "health" }),
    "health",
  );
  assert.equal(
    await cache.get({ ...request, force: true, load: async () => "recovered" }),
    "recovered",
  );
});

test("same-source refreshes join in-flight work instead of returning the old cached value", async () => {
  const { worker } = setup();
  await worker().get({ ...request, load: async () => "old" });
  const pending = deferred();
  const started = deferred();
  const first = worker().get({
    ...request,
    force: true,
    load: () => {
      started.resolve();
      return pending.promise;
    },
  });
  await started.promise;
  const second = worker().get({
    ...request,
    force: true,
    load: async () => assert.fail("duplicate request"),
  });
  pending.resolve("new");
  assert.deepEqual(await Promise.all([first, second]), ["new", "new"]);
});

test("independent disk stores deduplicate simultaneous startup loads", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "shape-widget-test-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  let calls = 0;
  const load = async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 50));
    return "shared result";
  };
  const workers = Array.from(
    { length: 5 },
    () => new WidgetCache(new WidgetDiskStore(directory)),
  );
  assert.deepEqual(
    await Promise.all(
      workers.map((worker) => worker.get({ ...request, load })),
    ),
    Array(5).fill("shared result"),
  );
  assert.equal(calls, 1);
});

test("a new local day cannot read yesterday's cached data", async () => {
  const { worker } = setup();
  const cache = worker();
  await cache.get({ ...request, load: async () => "yesterday" });
  assert.equal(cache.peek(request.key, "2026-12-04"), undefined);
  assert.equal(
    await cache.get({
      ...request,
      date: "2026-12-04",
      load: async () => "today",
    }),
    "today",
  );
});

test("an old day's pending response cannot overwrite the next day's result", async () => {
  const { worker } = setup();
  const pending = deferred();
  const started = deferred();
  const cache = worker();
  const old = cache.get({
    ...request,
    load: () => {
      started.resolve();
      return pending.promise;
    },
  });
  await started.promise;
  await cache.get({
    ...request,
    date: "2026-12-04",
    load: async () => "today",
  });
  pending.resolve("yesterday");
  await old;
  assert.equal(cache.peek(request.key, "2026-12-04").value, "today");
});

test("a crashed worker's expired request lease can be replaced", async () => {
  const { worker, advance } = setup();
  const pending = deferred();
  const started = deferred();
  const cache = worker();
  const old = cache.get({
    ...request,
    load: () => {
      started.resolve();
      return pending.promise;
    },
  });
  await started.promise;
  advance(30_001);
  assert.equal(
    await worker().get({ ...request, load: async () => "recovered" }),
    "recovered",
  );
  pending.resolve("late");
  assert.equal(await old, "recovered");
});
