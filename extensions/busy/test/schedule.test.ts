import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldSkipBackground, shouldStartFirstRefresh } from "../src/lib/schedule.ts";

const now = 1_800_000_000_000;

test("shouldSkipBackground: skips when the extension was used 4:59 min ago", () => {
  assert.equal(shouldSkipBackground(now - (4 * 60_000 + 59_000), now), true);
});

test("shouldSkipBackground: runs when the extension was used 5:00 min ago", () => {
  assert.equal(shouldSkipBackground(now - 5 * 60_000, now), false);
});

test("shouldSkipBackground: runs when the extension has never been used", () => {
  assert.equal(shouldSkipBackground(undefined, now), false);
});

test("shouldStartFirstRefresh: never once a full refresh has finished", () => {
  assert.equal(shouldStartFirstRefresh(true, undefined, now), false);
  assert.equal(shouldStartFirstRefresh(true, now - 2 * 60 * 60_000, now), false);
});

test("shouldStartFirstRefresh: starts when never refreshed and never attempted", () => {
  assert.equal(shouldStartFirstRefresh(false, undefined, now), true);
});

test("shouldStartFirstRefresh: waits an hour after an attempt", () => {
  assert.equal(shouldStartFirstRefresh(false, now - (59 * 60_000 + 59_000), now), false);
  assert.equal(shouldStartFirstRefresh(false, now - 60 * 60_000, now), true);
});
