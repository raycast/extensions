import assert from "node:assert/strict";
import { test } from "node:test";

import { scheduleWords } from "./schedule";

test("reads common crons as words", () => {
  assert.equal(scheduleWords("*/15 * * * *"), "Every 15 minutes");
  assert.equal(scheduleWords("0 * * * *"), "Every hour");
  assert.equal(scheduleWords("0 */2 * * *"), "Every 2 hours");
  assert.equal(scheduleWords("0 9 * * *", "Asia/Kolkata"), "Every day at 09:00 Asia/Kolkata");
  assert.equal(scheduleWords("30 8 * * 1-5"), "Weekdays at 08:30");
  assert.equal(scheduleWords("0 10 * * 0,6"), "Weekends at 10:00");
  assert.equal(scheduleWords("0 9 * * 1,3"), "Every Mon, Wed at 09:00");
});

test("keeps a cron it can't word as it is", () => {
  assert.equal(scheduleWords("0 9 1 * *"), "0 9 1 * *");
  assert.equal(scheduleWords("5-10 9 * * *"), "5-10 9 * * *");
  assert.equal(scheduleWords(undefined), "On a schedule");
});
