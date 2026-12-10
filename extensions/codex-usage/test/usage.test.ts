import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { dialPercent, resetCountdown } from "../src/usage-display.ts";

import {
  getUsage,
  parseRecentChats,
  parseUsageEvent,
  quotaWindows,
  readCredits,
  readSessionUsage,
} from "../src/codex.ts";

function usageEvent(context: number, total: number) {
  return JSON.stringify({
    timestamp: "2026-12-10T12:00:00Z",
    type: "event_msg",
    payload: {
      type: "token_count",
      info: {
        last_token_usage: { total_tokens: context },
        total_token_usage: { total_tokens: total },
        model_context_window: 272_000,
      },
    },
  });
}

test("calculates remaining allowance from the Codex bucket", () => {
  const result = quotaWindows({
    rateLimitsByLimitId: {
      codex: {
        primary: { usedPercent: 12.5, windowDurationMins: 10_080, resetsAt: 1_800_000_000 },
        secondary: { usedPercent: 104, windowDurationMins: 300 },
      },
    },
    rateLimits: { primary: { usedPercent: 89 } },
  });
  assert.deepEqual(result, [
    { id: "primary", remaining: 87.5, duration: 10_080, resetsAt: 1_800_000_000 },
    { id: "secondary", remaining: 0, duration: 300, resetsAt: undefined },
  ]);
});

test("supports a legacy response and does not invent an unavailable measurement", () => {
  assert.deepEqual(quotaWindows({ rateLimits: { secondary: { usedPercent: 0 } } }), [
    { id: "secondary", remaining: 100, duration: undefined, resetsAt: undefined },
  ]);
  assert.deepEqual(quotaWindows({ rateLimits: { primary: { usedPercent: null } } }), []);
});

test("keeps the credit balance, resets, and reported credit spending independent", () => {
  const result = {
    rateLimitsByLimitId: { codex: { credits: { balance: "-2.25" } } },
    rateLimits: { individualLimit: { unit: "credit", used: "9.5", limit: "unlimited" } },
    rateLimitResetCredits: { availableCount: 0 },
  };
  assert.deepEqual(readCredits(result), {
    balance: -2.25,
    resetsAvailable: 0,
    monthlySpend: { used: 9.5, limit: undefined, resetsAt: undefined },
  });
  assert.equal(readCredits({ rateLimits: { credits: { balance: "0" } } })?.balance, 0);
  assert.equal(readCredits({ rateLimits: { credits: { unlimited: true, balance: null } } })?.balance, "unlimited");
  assert.equal(readCredits({ rateLimits: { individualLimit: { unit: "usd", used: "9" } } }), undefined);
  assert.equal(readCredits({ rateLimits: { credits: { balance: null } } }), undefined);
});

test("recent chats keep server order and avoid private prompt previews", () => {
  const first = "01936080-b800-7c00-8000-000000000001";
  const second = "01936080-b800-7c00-8000-000000000002";
  assert.deepEqual(
    parseRecentChats([
      { id: first, name: "Release checklist", cwd: "/tmp/example", updatedAt: 1_800_000_000 },
      { id: first.toUpperCase(), name: "Repeated chat" },
      { id: "fake-url/../other", name: "Invalid ID" },
      { id: second, parentThreadId: first },
      { id: second, ephemeral: true },
      { id: second, preview: "Private user message", cwd: "relative" },
    ]),
    [
      { id: first, title: "Release checklist", directory: "/tmp/example", updatedAt: 1_800_000_000 },
      { id: second, title: "Untitled Chat", directory: undefined, updatedAt: undefined },
    ],
  );
});

test("reads only cumulative session tokens from token events", () => {
  assert.deepEqual(parseUsageEvent(usageEvent(32_675, 125_500)), {
    total: 125_500,
    recordedAt: Date.parse("2026-12-10T12:00:00Z"),
  });
  assert.equal(parseUsageEvent('{"type":"event_msg","payload":{"type":"token_count","info":null}}'), undefined);
  assert.equal(parseUsageEvent('{"type":"event_msg","payload":{"type":"token_count",'), undefined);
});

test("reads the last usable token event when the file is being appended", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "codex-usage-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "rollout.jsonl");
  await writeFile(path, [usageEvent(200, 400), usageEvent(900, 2_500), '{"type":"event_msg",'].join("\n"));
  assert.equal((await readSessionUsage(path, dir))?.total, 2_500);
  await writeFile(path, usageEvent(5, 6));
  assert.equal((await readSessionUsage(path, dir))?.total, 6);
});

test("ignores invalid dates without losing otherwise valid metrics", () => {
  const result = quotaWindows({ rateLimits: { primary: { usedPercent: 20, resetsAt: Number.MAX_VALUE } } });
  assert.equal(result[0]?.remaining, 80);
  assert.equal(result[0]?.resetsAt, undefined);
  const chats = parseRecentChats([{ id: "01936080-b800-7c00-8000-000000000001", updatedAt: Number.MAX_VALUE }]);
  assert.equal(chats[0]?.updatedAt, undefined);
});

test("ignores rollouts outside the sessions directory, including linked paths", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "codex-usage-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const sessions = join(dir, "sessions");
  await mkdir(sessions);
  const outside = join(dir, "outside.jsonl");
  await writeFile(outside, usageEvent(900, 2_500));
  const linked = join(sessions, "linked.jsonl");
  await symlink(outside, linked);
  assert.equal(await readSessionUsage(outside, sessions), undefined);
  assert.equal(await readSessionUsage(linked, sessions), undefined);
});

test("keeps local session usage when plan limits cannot be read", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "codex-usage-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const sessions = join(dir, "sessions");
  await mkdir(sessions);
  const path = join(sessions, "rollout.jsonl");
  const executable = join(dir, "fake-codex");
  const fixture = join(dir, "server.mjs");
  await writeFile(path, usageEvent(200, 300));
  await writeFile(executable, `#!/bin/sh\nexec "${process.execPath}" "${fixture}"\n`, {
    mode: 0o700,
  });
  await writeFile(
    fixture,
    `
    import { createInterface } from "node:readline";
    const send = (id, fields) => console.log(JSON.stringify({ id, ...fields }));
    createInterface({ input: process.stdin }).on("line", (line) => {
      const { id, method } = JSON.parse(line);
      if (method === "initialize") send(id, { result: {} });
      if (method === "account/rateLimits/read") send(id, { error: { message: "Login required" } });
      if (method === "thread/list") {
        const { params } = JSON.parse(line);
        const data = params.currentAccountOnly
          ? [{ id: "01936080-b800-7c00-8000-000000000001", name: "Release checklist", path: ${JSON.stringify(path)} }]
          : [];
        send(id, { result: { data } });
      }
    });
  `,
  );

  const result = await getUsage({ codexPath: executable, codexHome: dir }, undefined, true);
  assert.equal(result.rateStatus, "sign-in");
  assert.deepEqual(result.windows, []);
  assert.equal(result.session?.total, 300);
  assert.equal(result.recentChats?.[0]?.title, "Release checklist");
});

test("fits even a full quota inside a dial's short value", () => {
  for (let percent = 0; percent <= 100; percent++) {
    const value = dialPercent(percent / 100);
    assert.equal(value, `${percent}%`);
    assert.ok(value.length <= 4);
  }
  assert.equal(dialPercent(2), "100%");
  assert.equal(dialPercent(-1), "0%");
  assert.equal(dialPercent(NaN), "—");
});

test("shows a compact reset countdown with a precise label and timer fraction", () => {
  const now = 1_800_000_000_000;
  const weekly = { id: "primary", remaining: 100, duration: 7 * 24 * 60 };
  const at = (seconds: number) => resetCountdown({ ...weekly, resetsAt: now / 1000 + seconds }, now);

  assert.deepEqual(at(4 * 86400 + 3 * 3600), {
    label: "4d 3h",
    short: "4d",
    fraction: (4 * 86400 + 3 * 3600) / (7 * 86400),
  });
  assert.equal(at(23 * 3600 + 59 * 60)?.label, "23h 59m");
  assert.equal(at(23 * 3600 + 59 * 60)?.short, "23h");
  assert.equal(at(59 * 60)?.short, "59m");
  assert.equal(at(12)?.short, "<1m");
  assert.equal(at(-1)?.short, "Due");
  assert.equal(at(-1)?.fraction, 0);
  assert.equal(at(100 * 86400)?.short, ">99d");
  assert.equal(at(100 * 86400)?.fraction, 1);
  assert.equal(resetCountdown(weekly, now), undefined);
  assert.equal(resetCountdown({ ...weekly, duration: undefined, resetsAt: now / 1000 + 60 }, now)?.fraction, undefined);
});
