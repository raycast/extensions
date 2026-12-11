import assert from "node:assert/strict";
import test from "node:test";

import type { ClaudeUsage } from "../claude/types.ts";
import type { CodexUsage } from "../codex/types.ts";
import type { OpencodegoUsage } from "../opencode-go/types.ts";
import type { ZaiLimitEntry } from "../zai/types.ts";
import type { AntigravityUsage } from "../antigravity/types.ts";
import { getUsageLimits, resetAfter, windowLabel } from "./usage-limits.ts";

const claudeUsage: ClaudeUsage = {
  plan: "max",
  fiveHour: { percentageRemaining: 40, resetsIn: "2h 55m" },
  sevenDay: { percentageRemaining: 80, resetsIn: "2d 22h" },
  modelWindows: { opus: { percentageRemaining: 90, resetsIn: "3d" } },
  extraUsage: null,
  identity: null,
};

test("claude reports the 5-hour window first and per-model windows last", () => {
  assert.deepEqual(getUsageLimits("claude", claudeUsage, 0), [
    { key: "5-hour", label: "5-hour", percentageRemaining: 40, priority: 0, resetsAt: 10_500_000 },
    { key: "Weekly", label: "Weekly", percentageRemaining: 80, priority: 1, resetsAt: 252_000_000 },
    { key: "Opus", label: "Opus", percentageRemaining: 90, priority: 2, resetsAt: 259_200_000 },
  ]);
});

test("the lowest main limit comes first, even when a shorter window is healthier", () => {
  const usage = { ...claudeUsage, sevenDay: { percentageRemaining: 0, resetsIn: "2d" } };
  assert.deepEqual(
    getUsageLimits("claude", usage, 0).map(({ label, priority }) => ({ label, priority })),
    [
      { label: "5-hour", priority: 1 },
      { label: "Weekly", priority: 0 },
      { label: "Opus", priority: 2 },
    ],
  );
});

test("antigravity buckets with the same name in different groups get distinct keys", () => {
  const bucket = {
    displayName: "Weekly Limit Remaining",
    window: "weekly",
    percentLeft: 20,
    resetsIn: "1d",
    resetAt: null,
  };
  const usage: AntigravityUsage = {
    accountEmail: null,
    accountPlan: null,
    models: [],
    primaryModel: null,
    secondaryModel: null,
    tertiaryModel: null,
    quotaGroups: [
      { displayName: "Gemini", buckets: [{ ...bucket, bucketId: "gemini-weekly" }] },
      { displayName: "Claude", buckets: [{ ...bucket, bucketId: "claude-weekly", percentLeft: 60 }] },
    ],
  };
  assert.deepEqual(
    getUsageLimits("antigravity", usage, 0).map(({ key, name, priority }) => ({ key, name, priority })),
    [
      { key: "Gemini:gemini-weekly", name: "Gemini Weekly Limit Remaining", priority: 0 },
      { key: "Claude:claude-weekly", name: "Claude Weekly Limit Remaining", priority: 1 },
    ],
  );
});

test("resetAfter turns a duration measured at fetch time into a timestamp", () => {
  for (const [name, text, expected] of [
    ["days and hours", "2d 22h", 1_000 + 252_000_000],
    ["hours and minutes", "2h 5m", 1_000 + 7_500_000],
    ["seconds", "30s", 31_000],
    ["now", "now", 1_000],
    ["unknown", "unknown", null],
    ["missing", null, null],
  ] as const) {
    assert.equal(resetAfter(text, 1_000), expected, name);
  }
});

test("claude promotes the weekly window when there is no 5-hour window", () => {
  const limits = getUsageLimits("claude", { ...claudeUsage, fiveHour: null, modelWindows: {} }, 0);
  assert.deepEqual(
    limits.map(({ label, priority }) => ({ label, priority })),
    [{ label: "Weekly", priority: 0 }],
  );
});

test("codex resolves reset times against the fetch time", () => {
  const usage: CodexUsage = {
    account: "me",
    fiveHourLimit: { percentageRemaining: 25, resetsInSeconds: 600, limitWindowSeconds: 18_000 },
    additionalRateLimits: [
      {
        name: "Spark",
        windows: [{ percentageRemaining: 50, resetsInSeconds: 60, limitWindowSeconds: 604_800 }],
      },
    ],
    credits: { hasCredits: false, unlimited: false, balance: "0" },
  };
  assert.deepEqual(getUsageLimits("codex", usage, 1_000), [
    { key: "5-hour", label: "5-hour", percentageRemaining: 25, priority: 0, resetsAt: 601_000 },
    { key: "Spark Weekly", label: "Spark Weekly", percentageRemaining: 50, priority: 2, resetsAt: 61_000 },
  ]);
});

test("used percentages from opencode-go become remaining", () => {
  const window = { status: "ok", percent: 70, resetsAt: null };
  const usage: OpencodegoUsage = { rolling: window, weekly: window, monthly: window };
  assert.deepEqual(
    getUsageLimits("opencode-go", usage, 0).map((limit) => limit.percentageRemaining),
    [30, 30, 30],
  );
});

test("z.ai used percentages become remaining, and unknown ones are left out", () => {
  const entry: ZaiLimitEntry = {
    type: "TOKENS_LIMIT",
    windowDescription: "5 hours",
    usage: 25,
    currentValue: null,
    remaining: 75,
    percentage: Number.NaN,
    usageDetails: [],
    resetTime: null,
  };
  const limits = getUsageLimits(
    "zai",
    {
      tokenLimit: { ...entry, percentage: 10 },
      weeklyTokenLimit: null,
      timeLimit: entry,
      weeklyTimeLimit: null,
      planName: null,
    },
    0,
  );
  assert.deepEqual(
    limits.map(({ label, percentageRemaining }) => ({ label, percentageRemaining })),
    [{ label: "Tokens", percentageRemaining: 90 }],
  );
});

test("raycast without a known allowance reports no limit", () => {
  const usage = {
    plan: null,
    remainingCredits: 10,
    totalCredits: null,
    percentageRemaining: null,
    nextCreditsAt: null,
  };
  assert.deepEqual(getUsageLimits("raycast", usage, 0), []);
});

test("windowLabel names common window lengths", () => {
  assert.equal(windowLabel(18_000), "5-hour");
  assert.equal(windowLabel(86_400), "Daily");
  assert.equal(windowLabel(604_800), "Weekly");
  assert.equal(windowLabel(2_592_000), "30-day");
  assert.equal(windowLabel(0), null);
});
