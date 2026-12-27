// Tests for what selecting the Timer row does (src/time-entries/press.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import { countsAsRefresh, press } from "../src/time-entries/press.ts";
import type { Timer } from "../src/time-entries/vault.ts";

const timer = (daysAgo = 0) => ({ daysAgo, task: "Draft the proposal", start: "3:00pm", minutes: 12 }) as Timer;

test("a new install's first press shows the running timer; every press after that stops it", () => {
  assert.equal(press(timer(), false), "show");
  assert.equal(press(timer(), true), "stop");
});

test("with no timer running, a press opens Start Timer, the first one included", () => {
  assert.equal(press(null, false), "start");
  assert.equal(press(null, true), "start");
});

test("a timer left running on an earlier day opens its note, the first press included", () => {
  assert.equal(press(timer(1), false), "open");
  assert.equal(press(timer(1), true), "open");
});

test("the row's own refresh or a press counts; a refresh asked for by Start Timer or the widget doesn't", () => {
  assert.equal(countsAsRefresh(undefined), true);
  assert.equal(countsAsRefresh({}), true);
  assert.equal(countsAsRefresh({ asked: true }), false);
});
