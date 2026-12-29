import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  estimateRunway,
  mergeWidgetSnapshot,
  staleReadingTime,
  type Snapshot,
  nextRefreshDelay,
  widgetMetrics,
  quotaWindows,
  readCredits,
  readSessionUsage,
  resetCountdown,
} from "./usage-metrics.ts";

test("reads spend and balance from the corresponding Codex limit buckets", () => {
  const report = {
    rateLimitsByLimitId: {
      codex: {
        credits: { balance: "0" },
        individualLimit: { used: "2.50", limit: "25.00", unit: "credit" },
      },
    },
    rateLimits: { credits: { balance: "99" } },
    rateLimitResetCredits: { availableCount: 2 },
  };

  assert.deepEqual(readCredits(report), {
    balance: 0,
    monthlySpend: { used: 2.5, limit: 25, resetsAt: undefined },
  });
});

test("keeps reset entitlements and other currencies out of credit usage", () => {
  assert.equal(
    readCredits({
      rateLimits: { individualLimit: { used: "7", unit: "usd" } },
      rateLimitResetCredits: { availableCount: 2 },
    }),
    undefined,
  );
  assert.equal(
    readCredits({ rateLimits: { credits: { unlimited: true } } })?.balance,
    "unlimited",
  );
});

test("derives the weekly reset dial from the selected quota window", () => {
  const now = 1_767_225_600_000;
  const [weekly] = quotaWindows({
    rateLimits: {
      secondary: {
        usedPercent: 31,
        windowDurationMins: 10_080,
        resetsAt: now / 1000 + 259_200,
      },
    },
  });
  assert.equal(weekly.remaining, 69);
  assert.deepEqual(resetCountdown(weekly, now), {
    label: "3d",
    short: "3d",
    fraction: 3 / 7,
  });
});

test("reads only cumulative tokens within the Codex sessions directory", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "raycast-codex-usage-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const sessions = join(folder, "sessions");
  await mkdir(sessions);
  const event = JSON.stringify({
    type: "event_msg",
    payload: {
      type: "token_count",
      info: {
        last_token_usage: { total_tokens: 200 },
        total_token_usage: { total_tokens: 1250 },
      },
    },
  });
  const session = join(sessions, "local.jsonl");
  const outside = join(folder, "outside.jsonl");
  const link = join(sessions, "outside.jsonl");
  await Promise.all([
    writeFile(session, `${event}\n{"partiallyWritten":`),
    writeFile(outside, event),
    symlink(outside, link),
  ]);

  assert.deepEqual(await readSessionUsage(session, sessions), {
    total: 1250,
    recordedAt: undefined,
  });
  assert.equal(await readSessionUsage(link, sessions), undefined);
});

test("keeps all four default readings, skips duplicates and respects fixed styles", () => {
  assert.deepEqual(widgetMetrics(undefined, []), [
    "plan",
    "reset",
    "credits",
    "session",
  ]);
  const custom = ["today", "session", "today", "off"];
  assert.deepEqual(widgetMetrics("numbers", custom), ["today", "session"]);
  assert.deepEqual(widgetMetrics("rings", Array(4).fill("off")), []);
  assert.deepEqual(widgetMetrics("dials", custom), ["plan", "reset"]);
  assert.deepEqual(widgetMetrics("chart", custom), ["chart"]);
});

test("refreshes just after the earliest upcoming reset, never loops on an old one", () => {
  const plan = { id: "primary", remaining: 40, resetsAt: 105 };
  const secondary = { ...plan, id: "secondary", resetsAt: 102 };
  assert.equal(nextRefreshDelay([plan, secondary], 100000, 100500), 2500);
  assert.equal(nextRefreshDelay([plan], 100000, 110000), 0);
  assert.equal(nextRefreshDelay([plan], 105000, 105000), 300000);
  assert.equal(nextRefreshDelay([], 100000, 120000), 280000);
});

test("estimates remaining allowance only for established windows", () => {
  const plan = { id: "primary", duration: 120, resetsAt: 7200, remaining: 25 };
  const now = 3600000;
  assert.deepEqual(estimateRunway(plan, now), {
    lastsUntilReset: false,
    exhaustedAt: 4800000,
  });
  assert.equal(
    estimateRunway({ ...plan, remaining: 75 }, now)?.lastsUntilReset,
    true,
  );
  for (const remaining of [0, 100, NaN])
    assert.equal(estimateRunway({ ...plan, remaining }, now), undefined);
  assert.equal(estimateRunway(plan, 120000), undefined);
  assert.equal(estimateRunway(plan, 7200000), undefined);
  assert.equal(
    estimateRunway({ ...plan, duration: undefined }, now),
    undefined,
  );
});

const snapshot: Snapshot = {
  fetchedAt: 1000,
  windows: [{ id: "primary", remaining: 70 }],
  credits: { balance: 50 },
  daily: [{ startDate: "2026-01-01", tokens: 42 }],
  session: { total: 20 },
};
const success = { limits: false, session: false, daily: false };

test("a daily timeout keeps token totals while limits and session advance", () => {
  const update = mergeWidgetSnapshot(
    {
      fetchedAt: 2000,
      windows: [{ id: "primary", remaining: 60 }],
      session: { total: 30 },
    },
    { ...success, daily: true },
    snapshot,
  );
  assert.deepEqual(update.daily, snapshot.daily);
  assert.equal(update.windows[0].remaining, 60);
  assert.equal(update.session?.total, 30);
  for (const key of ["today", "week"])
    assert.equal(staleReadingTime(update, key, false), 1000);
  for (const key of ["plan", "pace", "session"])
    assert.equal(staleReadingTime(update, key, false), undefined);
});

test("repeated partial failures and a full outage preserve each last success time", () => {
  const failed = { ...success, limits: true };
  const partial = mergeWidgetSnapshot(
    { fetchedAt: 2000, windows: [], daily: [], session: { total: 35 } },
    failed,
    snapshot,
  );
  const next = mergeWidgetSnapshot(
    { fetchedAt: 3000, windows: [], daily: [] },
    { ...failed, session: true },
    partial,
  );
  assert.deepEqual(next.windows, snapshot.windows);
  assert.deepEqual(next.credits, snapshot.credits);
  assert.deepEqual(next.session, { total: 35 });
  for (const key of [
    "plan",
    "reset",
    "secondary",
    "pace",
    "credits",
    "spend",
  ]) {
    assert.equal(staleReadingTime(next, key, true), 1000);
  }
  assert.equal(staleReadingTime(next, "session", false), 2000);
  assert.equal(staleReadingTime(next, "today", false), undefined);
  assert.equal(staleReadingTime(next, "today", true), 3000);
});

test("first failure has no invented timestamp and cannot reuse a different Codex home", () => {
  const fresh = { fetchedAt: 2000, windows: [], codexHome: "new" };
  for (const previous of [undefined, { ...snapshot, codexHome: "old" }]) {
    const update = mergeWidgetSnapshot(
      fresh,
      { ...success, session: true, daily: true },
      previous,
    );
    assert.equal(update.session, undefined);
    assert.equal(update.daily, undefined);
    assert.equal(staleReadingTime(update, "today", false), null);
    assert.equal(staleReadingTime(update, "session", false), null);
  }
});

test("successful empty responses clear cached values and stale flags", () => {
  const partial = mergeWidgetSnapshot(
    { fetchedAt: 2000, windows: [], blocked: true },
    { ...success, daily: true, session: true },
    snapshot,
  );
  assert.equal(partial.blocked, true);
  assert.equal(partial.credits, undefined);
  assert.deepEqual(partial.windows, []);
  const recovered = mergeWidgetSnapshot(
    { fetchedAt: 3000, windows: [], daily: [] },
    success,
    partial,
  );
  assert.equal(recovered.session, undefined);
  assert.deepEqual(recovered.daily, []);
  assert.deepEqual(recovered.staleAt, {});
  assert.equal(recovered.blocked, undefined);
});
