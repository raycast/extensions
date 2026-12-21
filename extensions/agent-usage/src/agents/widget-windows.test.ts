import assert from "node:assert/strict";
import test from "node:test";

import type { ClaudeUsage } from "../claude/types.ts";
import { effectiveRemainingPercent } from "../codex/effective-remaining.ts";
import type { CodexUsage } from "../codex/types.ts";
import type { DroidUsage } from "../droid/types.ts";
import type { KimiUsage } from "../kimi/types.ts";
import type { MinimaxCNUsage } from "../minimaxcn/types.ts";
import type { MistralUsage } from "../mistral/types.ts";
import type { OpencodegoUsage } from "../opencode-go/types.ts";
import type { VercelTokenPassUsage } from "../vercel-token-pass/types.ts";
import type { ZaiLimitEntry, ZaiUsage } from "../zai/types.ts";
import { WIDGET_METRICS } from "./widget-metrics.ts";
import {
  getClaudeWindows,
  getCodexWindows,
  getDroidWindows,
  getKimiWindows,
  getMinimaxCNWindows,
  getMistralWindows,
  getOpencodegoWindows,
  getVercelTokenPassWindows,
  getZaiWindows,
} from "./widget-windows.ts";

test("Claude exposes its 5h and weekly windows and skips missing ones", () => {
  const usage = {
    fiveHour: { percentageRemaining: 91, resetsIn: null },
    sevenDay: null,
  } as unknown as ClaudeUsage;
  assert.deepEqual(getClaudeWindows(usage), [{ key: "5h", label: "5h", remaining: 91 }]);
});

test("OpenCode Go and z.ai flip their used percentages to remaining", () => {
  const go = {
    rolling: { status: "ok", percent: 10, resetsAt: null },
    weekly: { status: "ok", percent: 40, resetsAt: null },
    monthly: { status: "ok", percent: 75, resetsAt: null },
  } as OpencodegoUsage;
  assert.deepEqual(getOpencodegoWindows(go), [
    { key: "5h", label: "5h", remaining: 90 },
    { key: "week", label: "Week", remaining: 60 },
    { key: "month", label: "Month", remaining: 25 },
  ]);

  const zai = {
    tokenLimit: { percentage: 30, windowDescription: "5 hours", resetTime: null },
    weeklyTokenLimit: null,
    timeLimit: { percentage: 99, windowDescription: "1 days", resetTime: null },
    weeklyTimeLimit: null,
    planName: null,
  } as unknown as ZaiUsage;
  assert.deepEqual(getZaiWindows(zai), [{ key: "short", label: "5h", remaining: 70 }]);
});

test("Kimi labels its rate window by duration", () => {
  const usage = {
    limit: 200,
    used: 50,
    remaining: 150,
    resetTime: "",
    rateLimit: { windowMinutes: 300, limit: 100, used: 80, remaining: 20, resetTime: "" },
  } as KimiUsage;
  assert.deepEqual(getKimiWindows(usage), [
    { key: "rate", label: "5h", remaining: 20 },
    { key: "quota", label: "Quota", remaining: 75 },
  ]);
});

test("Codex turns reset seconds into an absolute reset time", () => {
  const usage = {
    account: "a",
    fiveHourLimit: { percentageRemaining: 40, resetsInSeconds: 7800, limitWindowSeconds: 18000 },
    credits: { hasCredits: false, unlimited: false, balance: "0" },
  } as CodexUsage;
  const fetchedAt = Date.UTC(2026, 11, 10, 12, 0, 0);
  // Anchored to the fetch, not to whenever the cached payload is read.
  assert.deepEqual(getCodexWindows(usage, fetchedAt), [
    { key: "5h", label: "5h", remaining: 40, resetsAt: fetchedAt + 7800 * 1000 },
  ]);
});

test("Mistral exposes API and Vibe & Studio separately", () => {
  const usage = [
    { name: "Vibe & Studio", percentageRemaining: 10, resetAt: null },
    { name: "API", percentageRemaining: 64, resetAt: null },
  ] as MistralUsage;
  assert.deepEqual(getMistralWindows(usage), [
    { key: "api", label: "API", remaining: 64 },
    { key: "studio", label: "Studio", remaining: 10 },
  ]);
});

test("Droid only offers Premium when the plan has a premium allowance", () => {
  const tier = (usedRatio: number, totalAllowance: number) => ({
    userTokens: 0,
    orgTotalTokensUsed: 0,
    orgOverageUsed: 0,
    basicAllowance: 0,
    totalAllowance,
    orgOverageLimit: 0,
    usedRatio,
  });
  const usage = { startDate: 0, endDate: 0, standard: tier(0.25, 100), premium: tier(0, 0) } as DroidUsage;
  assert.deepEqual(getDroidWindows(usage), [{ key: "standard", label: "Standard", remaining: 75 }]);
});

test("every extractor key is declared in the metric catalog", () => {
  const declared = (id: keyof typeof WIDGET_METRICS) => new Set(WIDGET_METRICS[id].map((m) => m.key));
  for (const key of ["5h", "week", "month"]) assert.ok(declared("opencode-go").has(key));
  for (const key of ["api", "studio"]) assert.ok(declared("mistral").has(key));
  for (const key of ["standard", "premium"]) assert.ok(declared("droid").has(key));
  for (const key of ["rate", "quota"]) assert.ok(declared("kimi").has(key));
});

test("Vercel Token Pass exposes its 5-hour window and monthly allowance", () => {
  const usage: VercelTokenPassUsage = {
    remaining: 4.5,
    granted: 5,
    percentageRemaining: 90,
    resetsAt: "2027-01-18T08:00:00.000Z",
    window: {
      limit: 1,
      used: 0.25,
      percentageRemaining: 75,
      startedAt: "2026-12-19T07:00:00.000Z",
      resetsAt: "2026-12-19T12:00:00.000Z",
    },
  };
  assert.deepEqual(getVercelTokenPassWindows(usage), [
    {
      key: "5h",
      label: "5h",
      remaining: 75,
      resetsAt: Date.parse("2026-12-19T12:00:00.000Z"),
    },
    {
      key: "month",
      label: "Month",
      remaining: 90,
      resetsAt: Date.parse("2027-01-18T08:00:00.000Z"),
    },
  ]);

  const plus = { ...usage, window: null };
  assert.deepEqual(getVercelTokenPassWindows(plus), [
    {
      key: "month",
      label: "Month",
      remaining: 90,
      resetsAt: Date.parse("2027-01-18T08:00:00.000Z"),
    },
  ]);
});

test("extractor labels match the catalog's short labels", () => {
  const label = (id: keyof typeof WIDGET_METRICS, key: string) => WIDGET_METRICS[id].find((m) => m.key === key)?.label;
  assert.equal(label("mistral", "studio"), "Studio");
  assert.equal(label("droid", "standard"), "Standard");
  assert.equal(label("opencode-go", "week"), "Week");
});

test("Codex includes Code Review so Tightest Limit matches the list accessory", () => {
  const window = (percentageRemaining: number) => ({ percentageRemaining, resetsInSeconds: 60, limitWindowSeconds: 1 });
  const usage = {
    account: "a",
    fiveHourLimit: window(90),
    weeklyLimit: window(85),
    codeReviewLimit: window(0),
    credits: { hasCredits: false, unlimited: false, balance: "0" },
  } as CodexUsage;
  const windows = getCodexWindows(usage, 0);
  assert.deepEqual(
    windows.map((w) => [w.key, w.remaining]),
    [
      ["5h", 90],
      ["week", 85],
      ["review", 0],
    ],
  );
  assert.equal(Math.min(...windows.map((w) => w.remaining)), effectiveRemainingPercent(usage));
});

test("z.ai classifies windows by their reported duration, not by field", () => {
  const entry = (windowDescription: string, percentage: number) => ({
    type: "TOKENS_LIMIT",
    windowDescription,
    usage: null,
    currentValue: null,
    remaining: null,
    percentage,
    usageDetails: [],
    resetTime: null,
  });
  const usage = (tokenLimit: unknown, weeklyTokenLimit: unknown) =>
    ({ tokenLimit, weeklyTokenLimit, timeLimit: null, weeklyTimeLimit: null, planName: null }) as unknown as ZaiUsage;

  // The parser puts a lone seven-day quota in tokenLimit.
  assert.deepEqual(getZaiWindows(usage(entry("7 days", 25), null)), [{ key: "week", label: "Week", remaining: 75 }]);
  assert.deepEqual(
    getZaiWindows(usage(entry("1 days", 10), entry("30 days", 22))).map((w) => [w.key, w.label]),
    [
      ["short", "1d"],
      ["month", "Month"],
    ],
  );
});

test("MinimaxCN treats a missing percentage with a running reset timer as exhausted", () => {
  const model = {
    start_time: 0,
    end_time: 0,
    remains_time: 3_600_000,
    current_interval_total_count: 0,
    current_interval_usage_count: 0,
    model_name: "MinimaxCN-M2",
    current_weekly_total_count: 0,
    current_weekly_usage_count: 0,
    weekly_start_time: 0,
    weekly_end_time: 0,
    weekly_remains_time: 86_400_000,
    current_interval_status: 1,
    current_interval_remaining_percent: 64,
    current_weekly_status: 1,
  };
  const windows = getMinimaxCNWindows({ modelRemains: [model], planName: null } as MinimaxCNUsage, 0);
  assert.deepEqual(
    windows.map((w) => [w.key, w.remaining]),
    [
      ["5h", 64],
      ["week", 0],
    ],
  );
  // Without a running timer there is no reading, as in the main command.
  const idle = getMinimaxCNWindows(
    {
      modelRemains: [{ ...model, weekly_remains_time: 0 }],
      planName: null,
    } as MinimaxCNUsage,
    0,
  );
  assert.deepEqual(
    idle.map((w) => w.key),
    ["5h"],
  );
});

test("Claude prefers the absolute reset time and skips it for caches that predate it", () => {
  const resetsAt = "2026-12-10T14:00:00.000Z";
  const usage = {
    fiveHour: { percentageRemaining: 50, resetsIn: "2h", resetsAt },
    sevenDay: { percentageRemaining: 70, resetsIn: "3d" },
  } as unknown as ClaudeUsage;
  assert.deepEqual(getClaudeWindows(usage), [
    { key: "5h", label: "5h", remaining: 50, resetsAt: Date.parse(resetsAt) },
    { key: "week", label: "Week", remaining: 70 },
  ]);
});

test("z.ai keeps the tightest quota when two windows share a slot", () => {
  const entry = (windowDescription: string, remaining: number, resetTime: string | null = null) =>
    ({
      type: "TOKENS_LIMIT",
      windowDescription,
      usage: null,
      currentValue: null,
      remaining: null,
      percentage: 100 - remaining,
      usageDetails: [],
      resetTime,
    }) as unknown as ZaiLimitEntry;
  const usage = (tokenLimit: unknown, weeklyTokenLimit: unknown) =>
    ({ tokenLimit, weeklyTokenLimit, timeLimit: null, weeklyTimeLimit: null, planName: null }) as unknown as ZaiUsage;

  // A daily window with 95% left must not hide a 5h window with 0% left.
  assert.deepEqual(getZaiWindows(usage(entry("1 days", 95), entry("5 hours", 0, "2026-12-10T14:00:00.000Z"))), [
    { key: "short", label: "5h", remaining: 0, resetsAt: Date.parse("2026-12-10T14:00:00.000Z") },
  ]);
});

test("z.ai falls back to counts when the API omits the percentage", () => {
  const counts = (remaining: number | null, usage: number | null) =>
    ({
      type: "TOKENS_LIMIT",
      windowDescription: "5 hours",
      usage,
      currentValue: null,
      remaining,
      percentage: null,
      usageDetails: [],
      resetTime: null,
    }) as unknown as ZaiLimitEntry;
  const usage = (tokenLimit: unknown) =>
    ({ tokenLimit, weeklyTokenLimit: null, timeLimit: null, weeklyTimeLimit: null, planName: null }) as ZaiUsage;

  assert.deepEqual(getZaiWindows(usage(counts(30, 70))), [{ key: "short", label: "5h", remaining: 30 }]);
  // An untouched zero quota is full, as in the main command.
  assert.deepEqual(getZaiWindows(usage(counts(0, 0))), [{ key: "short", label: "5h", remaining: 100 }]);
  // Neither field gives a reading.
  assert.deepEqual(getZaiWindows(usage(counts(null, 10))), []);
});

test("Claude counts model-scoped weekly limits, so Tightest Limit can't stay green", () => {
  const resetsAt = "2026-12-14T12:00:00.000Z";
  const usage = {
    fiveHour: { percentageRemaining: 80, resetsIn: null },
    sevenDay: { percentageRemaining: 60, resetsIn: null },
    modelWindows: {
      sonnet: { percentageRemaining: 0, resetsIn: null, resetsAt },
      fable: { percentageRemaining: 45, resetsIn: null },
    },
  } as unknown as ClaudeUsage;

  const windowsOf = getClaudeWindows(usage);
  assert.deepEqual(windowsOf, [
    { key: "5h", label: "5h", remaining: 80 },
    { key: "week", label: "Week", remaining: 60 },
    { key: "model:sonnet", label: "Weekly Sonnet", remaining: 0, resetsAt: Date.parse(resetsAt) },
    { key: "model:fable", label: "Weekly Fable", remaining: 45 },
  ]);
  // The headline is the lowest window, which is the exhausted model limit, not the shared 60%.
  assert.equal(Math.min(...windowsOf.map((w) => w.remaining)), 0);
});

test("Claude tolerates caches that predate modelWindows", () => {
  const usage = { fiveHour: { percentageRemaining: 50, resetsIn: null }, sevenDay: null } as unknown as ClaudeUsage;
  assert.deepEqual(getClaudeWindows(usage), [{ key: "5h", label: "5h", remaining: 50 }]);
});
