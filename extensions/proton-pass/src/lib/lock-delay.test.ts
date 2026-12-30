import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LOCK_DELAY, MAX_LOCK_DELAY, delayChoices, delayLabel } from "./lock-delay";

test("the lock's delays are named in seconds up to a minute, then in minutes", () => {
  assert.deepEqual(delayChoices().map(delayLabel), [
    "30 seconds",
    "1 minute",
    "2 minutes",
    "5 minutes",
    "10 minutes",
    "15 minutes",
  ]);
  assert.equal(delayLabel(45), "45 seconds");
  assert.equal(delayLabel(90), "90 seconds");
  assert.equal(delayLabel(420), "7 minutes");
  assert.equal(delayLabel(DEFAULT_LOCK_DELAY), "5 minutes");
  // The longest one offered is the longest pass-cli takes, which the screens say.
  assert.equal(Math.max(...delayChoices()), MAX_LOCK_DELAY);
  assert.equal(delayLabel(MAX_LOCK_DELAY), "15 minutes");
});

test("a delay set in a terminal is among the choices, in its place", () => {
  assert.deepEqual(delayChoices(420), [30, 60, 120, 300, 420, 600, 900]);
  assert.deepEqual(delayChoices(300), [30, 60, 120, 300, 600, 900]);
});
