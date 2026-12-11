import assert from "node:assert/strict";
import test from "node:test";

import {
  formatResetsIn,
  getWarningLevel,
  isReadingStale,
  MAX_GAUGES,
  pickAccountReadings,
  pickReading,
  selectGaugeLimits,
} from "./usage-gauges.ts";
import type { LimitSource } from "./usage-gauges.ts";
import type { LimitPriority } from "./usage-limits.ts";

function source(rowId: string, priorities: LimitPriority[]): LimitSource {
  return {
    agentId: "claude",
    rowId,
    title: rowId,
    limits: priorities.map((priority, index) => ({
      label: `${rowId}-${index}`,
      percentageRemaining: 50,
      priority,
      resetsAt: null,
    })),
    fetchedAt: 0,
    isStale: false,
    refreshFailed: false,
  };
}

test("every provider's binding limit comes before secondary ones, in provider order", () => {
  const labels = selectGaugeLimits([source("claude", [0, 1, 2]), source("codex", [0, 1])]).map((g) => g.label);
  assert.deepEqual(labels, ["claude-0", "codex-0", "claude-1", "codex-1", "claude-2"]);
});

test("gauges are capped at twelve", () => {
  const priorities: LimitPriority[] = Array.from({ length: 10 }, () => 2);
  const gauges = selectGaugeLimits([source("a", priorities), source("b", [0, ...priorities])]);
  assert.equal(gauges.length, MAX_GAUGES);
  assert.equal(gauges[0].label, "b-0");
});

test("a failed refresh falls back to the last success", () => {
  const success = { usage: "ok", error: null, timestamp: 1, authHash: "" };
  const failure = { usage: null, error: { type: "network_error" }, timestamp: 2, authHash: "" };
  assert.deepEqual(pickReading(failure, success), { usage: "ok", fetchedAt: 1, refreshFailed: true });
  assert.deepEqual(pickReading(success, success), { usage: "ok", fetchedAt: 1, refreshFailed: false });
  assert.equal(pickReading(failure, undefined), null);
});

test("account readings fall back per account", () => {
  const row = (accountId: string, usage: string | null) => ({
    accountId,
    label: accountId,
    usage,
    error: usage ? null : { type: "unauthorized" },
  });
  const latest = { usage: [row("a", "new"), row("b", null), row("c", null)], error: null, timestamp: 5, authHash: "" };
  const lastSuccess = { usage: [row("a", "old"), row("b", "old")], error: null, timestamp: 1, authHash: "" };
  assert.deepEqual(pickAccountReadings(latest, lastSuccess), [
    { accountId: "a", label: "a", usage: "new", fetchedAt: 5, refreshFailed: false },
    { accountId: "b", label: "b", usage: "old", fetchedAt: 1, refreshFailed: true },
  ]);
});

test("a reading goes stale after three missed refreshes, and no sooner than ten minutes", () => {
  assert.equal(isReadingStale(0, 9 * 60_000, 60_000), false);
  assert.equal(isReadingStale(0, 11 * 60_000, 60_000), true);
  assert.equal(isReadingStale(0, 40 * 60_000, 15 * 60_000), false);
});

test("only low remaining quota gets a warning", () => {
  assert.equal(getWarningLevel(50), null);
  assert.equal(getWarningLevel(30), "warning");
  assert.equal(getWarningLevel(10), "critical");
});

test("formatResetsIn handles timestamps and provider text", () => {
  assert.equal(formatResetsIn(3_600_000 + 1_000, 1_000), "Resets in 1h");
  assert.equal(formatResetsIn(0, 1_000), "Resets now");
  assert.equal(formatResetsIn("2h 5m", 0), "Resets in 2h 5m");
  assert.equal(formatResetsIn("unknown", 0), null);
  assert.equal(formatResetsIn(null, 0), null);
});
