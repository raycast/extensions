import assert from "node:assert/strict";
import test from "node:test";
import { updateHistory, type History, type Meter } from "./pace.ts";
import { DAY } from "./activity.ts";

const now = Date.parse("2026-12-12T12:00:00Z");
const minute = 60000;
const sample = (history: History, min: number, remaining: number, reset = now + 240 * minute, unit?: Meter["unit"]) =>
  updateHistory(history, [{ label: "Session", remaining, reset: reset || undefined, unit }], now + min * minute);

test("forecasts require three fresh samples and at least 15 minutes", () => {
  const first = sample({}, 0, 55);
  const second = sample(first.history, 5, 50);
  assert.match(sample(second.history, 10, 45).rows[0].value, /Learning/);
  const risk = sample(second.history, 15, 40);
  assert.equal(risk.rows[0].value, "60%/h");
  assert.equal(risk.rows[0].meta, "~40m");
  assert.equal(risk.rows[0].tone, "warning");
  assert.equal(sample(risk.history, 16, 0).rows[0].value, "Exhausted");
});

test("forecast resets at a refill, changed deadline or long gap", () => {
  const a = sample({}, 0, 95);
  const b = sample(a.history, 10, 94);
  const c = sample(b.history, 20, 93);
  assert.match(c.rows[0].value, /%\/h$/);
  assert.match(c.rows[0].meta ?? "", /^~/);
  assert.equal(c.rows[0].tone, undefined);
  assert.match(sample(c.history, 30, 100).rows[0].value, /Learning/);
  assert.match(sample(c.history, 30, 90, now + DAY).rows[0].value, /Learning/);
  assert.match(sample(c.history, 150, 90).rows[0].value, /Learning/);
});

test("rapid refreshes and flat readings do not invent burn", () => {
  let state = sample({}, 0, 88);
  for (let m = 1; m <= 16; m++) state = sample(state.history, m, 88);
  assert.equal(Object.values(state.history)[0].length, 4);
  assert.equal(state.rows[0].value, "No recent use");
});

test("history compares like times, prunes old readings and skips gaps", () => {
  const old = sample({}, -9 * 1440, 30);
  const week = sample(old.history, -7 * 1440, 90);
  const day = sample(week.history, -1440, 65);
  const current = sample(day.history, 0, 73);
  assert.deepEqual(
    current.rows.slice(1).map((row) => row.value),
    ["+8%", "−17%"],
  );
  assert.equal(Object.values(current.history)[0].length, 3);
  assert.equal(sample(day.history, 90, 73).rows.length, 1);
});

test("memory has comparisons only and wallet rates use dollars", () => {
  assert.deepEqual(sample({}, 0, 0, 0, "GiB").rows, []);
  const a = sample({}, 0, 5, 0, "USD");
  const b = sample(a.history, 15, 4.5, 0, "USD");
  const wallet = sample(b.history, 30, 4, 0, "USD").rows[0];
  assert.deepEqual([wallet.value, wallet.meta], ["$2.00/h", "~2h"]);
});
