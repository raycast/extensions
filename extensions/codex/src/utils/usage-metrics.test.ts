import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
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
