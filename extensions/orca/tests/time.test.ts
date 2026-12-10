import assert from "node:assert/strict";
import { test } from "node:test";

import { homedir } from "node:os";

import { shortenHomePath } from "../src/paths.ts";
import { formatDateTime, formatSince, formatUntil } from "../src/time.ts";

const NOW = 1_700_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

test("time since reads in minutes, hours, then days, rounding down", () => {
  assert.equal(formatSince(NOW - 59_999, NOW), "just now");
  assert.equal(formatSince(NOW - MINUTE, NOW), "1m ago");
  assert.equal(formatSince(NOW - HOUR + 1, NOW), "59m ago");
  assert.equal(formatSince(NOW - 5 * HOUR, NOW), "5h ago");
  assert.equal(formatSince(NOW - 3 * DAY - HOUR, NOW), "3d ago");
});

test("a start in the future counts as just now", () => {
  assert.equal(formatSince(NOW + HOUR, NOW), "just now");
});

test("time until reads in minutes, hours, then days, and is due within a minute", () => {
  assert.equal(formatUntil(NOW + 30_000, NOW), "due now");
  assert.equal(formatUntil(NOW - HOUR, NOW), "due now");
  assert.equal(formatUntil(NOW + 5 * MINUTE, NOW), "in 5m");
  assert.equal(formatUntil(NOW + 2 * HOUR + MINUTE, NOW), "in 2h");
  assert.equal(formatUntil(NOW + 2 * DAY, NOW), "in 2d");
});

test("a date is shown in the zone it was saved with", () => {
  // 2023-11-14T22:13:20Z is already the 15th in Tokyo.
  assert.match(formatDateTime(NOW, "Asia/Tokyo"), /^Nov 15, 2023/);
  assert.match(formatDateTime(NOW, "America/Los_Angeles"), /^Nov 14, 2023/);
});

test("a zone Intl does not know falls back to the local one", () => {
  assert.equal(formatDateTime(NOW, "Not/AZone"), formatDateTime(NOW));
});

test("the home folder shortens to a tilde, and only as a whole path segment", () => {
  const home = homedir();

  assert.equal(shortenHomePath(home), "~");
  assert.equal(shortenHomePath(`${home}/code/api`), "~/code/api");
  assert.equal(shortenHomePath(`${home}-other/code`), `${home}-other/code`);
  assert.equal(shortenHomePath("/opt/app"), "/opt/app");
});
