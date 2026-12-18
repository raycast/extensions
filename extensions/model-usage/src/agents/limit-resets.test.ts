import assert from "node:assert/strict";
import test from "node:test";

import { activeResetExpiries, formatResetCount, formatTokenCount, resetTone } from "./limit-resets.ts";

const NOW = Date.parse("2026-12-14T12:00:00Z");
const HOUR = 60 * 60 * 1000;

test("activeResetExpiries drops past and unreadable expiries and sorts the rest", () => {
  const expiries = [
    new Date(NOW + 5 * HOUR).toISOString(),
    new Date(NOW - HOUR).toISOString(),
    "not a date",
    String((NOW + HOUR) / 1000),
  ];
  assert.deepEqual(
    activeResetExpiries(expiries, NOW).map((date) => date.getTime()),
    [NOW + HOUR, NOW + 5 * HOUR],
  );
});

test("resetTone is red within 48 hours, orange within a week, neutral after", () => {
  assert.equal(resetTone([new Date(NOW + 47 * HOUR).toISOString()], NOW), "critical");
  assert.equal(resetTone([new Date(NOW + 72 * HOUR).toISOString()], NOW), "warning");
  assert.equal(resetTone([new Date(NOW + 8 * 24 * HOUR).toISOString()], NOW), undefined);
  assert.equal(resetTone([], NOW), undefined);
});

test("formats counts like OpenUsage", () => {
  assert.equal(formatResetCount(4), "4 available");
  assert.equal(formatTokenCount(16_600_000), "16.6M tokens");
  assert.equal(formatTokenCount(139_640_000), "139.6M tokens");
  assert.equal(formatTokenCount(1_000_000_000), "1B tokens");
  assert.equal(formatTokenCount(950), "950 tokens");
});
