import assert from "node:assert/strict";
import { test } from "node:test";
import { createWriteThrottle } from "../src/lib/write-throttle.ts";

test("the first write passes and a burst of updates is blocked", () => {
  let now = 1_000;
  const canWrite = createWriteThrottle(60_000, () => now);
  assert.equal(canWrite(), true);
  for (let i = 0; i < 54; i++) {
    now += 150;
    assert.equal(canWrite(), false);
  }
});

test("the next write passes once the interval has elapsed", () => {
  let now = 0;
  const canWrite = createWriteThrottle(60_000, () => now);
  assert.equal(canWrite(), true);
  now = 59_999;
  assert.equal(canWrite(), false);
  now = 60_000;
  assert.equal(canWrite(), true);
  now = 60_001;
  assert.equal(canWrite(), false);
});

test("blocked calls do not postpone the next allowed write", () => {
  let now = 0;
  const canWrite = createWriteThrottle(1_000, () => now);
  assert.equal(canWrite(), true);
  for (now = 100; now < 1_000; now += 100) {
    assert.equal(canWrite(), false);
  }
  now = 1_000;
  assert.equal(canWrite(), true);
});
