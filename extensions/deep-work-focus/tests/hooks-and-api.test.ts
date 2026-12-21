import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { handleApiRequest } from "../src/lib/api.ts";
import { saveHook } from "../src/lib/catalog.ts";
import { appendSessionLogEntry, drainPendingEvents, listHookDeliveryRecords } from "../src/lib/hooks.ts";
import { ensurePrivateDir, supportPaths, writeAtomicJson } from "../src/lib/ipc.ts";
import type { EventV1, ResultV1, State } from "../src/lib/types.ts";

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "deep-work-focus-hooks-api-"));
}

test("hooks drain in timestamp/rev order, isolate failures, never auto-retry crash claims, and respect disabled session log", async () => {
  const dir = makeTempDir();
  const logDir = makeTempDir();
  try {
    const outFile = path.join(dir, "hook-output.txt");

    const { hook: h1 } = await saveHook(dir, {
      name: "Shell Stdin Capture",
      enabled: true,
      event: "onComplete",
      target: { kind: "shell", source: `cat >> "${outFile}" && echo "" >> "${outFile}"` },
    });
    const { hook: h2 } = await saveHook(dir, {
      name: "Failing Hook",
      enabled: true,
      event: "onComplete",
      target: { kind: "shell", source: "exit 1" },
    });
    await saveHook(dir, {
      name: "Disabled Hook",
      enabled: false,
      event: "onComplete",
      target: { kind: "shell", source: "exit 1" },
    });

    const sid = randomUUID();
    const ev1: EventV1 = {
      v: 1,
      eventId: `${sid}-2`,
      sessionId: sid,
      rev: 2,
      at: 1_766_322_400_000,
      event: "onComplete",
      goal: "Write [Spec] *v1* & Ship",
      elapsedMs: 1_500_000,
      blockedCount: 3,
    };

    const paths = supportPaths(dir);
    ensurePrivateDir(paths.events);
    writeAtomicJson(path.join(paths.events, `${ev1.eventId}.json`), ev1);

    // Disabled session log must NOT create any file
    const summary1 = await drainPendingEvents(
      dir,
      { sessionLog: false, logFolder: logDir },
      {
        launchExtension: async () => {},
        openDeeplink: async () => {},
      },
    );
    assert.equal(summary1.eventsProcessed, 1);
    assert.equal(summary1.hooksRun, 2);
    assert.equal(summary1.failures.length, 1);
    assert.equal(summary1.failures[0]?.hookId, h2.id);
    assert.equal(fs.existsSync(path.join(logDir, "Deep Work Focus.md")), false);

    // Verify shell hook received exact event JSON on stdin
    const captured = JSON.parse(fs.readFileSync(outFile, "utf8").trim()) as EventV1;
    assert.equal(captured.eventId, ev1.eventId);
    assert.equal(captured.goal, ev1.goal);

    // Simulate crash during delivery (existing "claimed" record) -> must NOT auto-retry
    const ev2: EventV1 = { ...ev1, rev: 3, eventId: `${sid}-3`, at: 1_766_322_500_000 };
    writeAtomicJson(path.join(paths.events, `${ev2.eventId}.json`), ev2);
    ensurePrivateDir(paths.claims);
    const interruptedClaim = path.join(paths.claims, `${ev2.eventId}__${h1.id}.json`);
    writeAtomicJson(interruptedClaim, {
      v: 1,
      eventId: ev2.eventId,
      hookId: h1.id,
      hookName: h1.name,
      event: ev2.event,
      status: "claimed",
      at: Date.now(),
      finishedAt: null,
      error: null,
    });

    const summary2 = await drainPendingEvents(
      dir,
      { sessionLog: true, logFolder: logDir },
      {
        launchExtension: async () => {},
        openDeeplink: async () => {},
      },
    );
    assert.equal(summary2.eventsProcessed, 1);
    assert.equal(summary2.hooksRun, 1); // Only h2 ran; h1 was NOT retried!

    const records = listHookDeliveryRecords(dir);
    assert.ok(records.some((r) => r.eventId === ev2.eventId && r.hookId === h1.id && r.status === "claimed"));

    // Enabled session log wrote escaped single-line bullet & deduplicates by eventId
    const logPath = path.join(logDir, "Deep Work Focus.md");
    const logBefore = fs.readFileSync(logPath, "utf8");
    assert.ok(logBefore.includes(`\`${ev2.eventId}\``));
    assert.ok(!logBefore.includes("\n\n"));
    const dupRes = appendSessionLogEntry(ev2, { sessionLog: true, logFolder: logDir });
    assert.equal(dupRes.written, false);
    assert.equal(fs.readFileSync(logPath, "utf8"), logBefore);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(logDir, { recursive: true, force: true });
  }
});

test("API validates inputs, replays cached requestId, rejects payload mismatch, and delivers sanitized callback", async () => {
  const dir = makeTempDir();
  try {
    const reqId = randomUUID();
    const callbacks: ResultV1[] = [];
    let startCalls = 0;

    const fakeState: State = {
      v: 1,
      id: randomUUID(),
      rev: 1,
      phase: "running",
      plan: {
        config: {
          goal: "Secret Personal Goal",
          durationMin: 20,
          mode: "block",
          apps: ["com.tinyspeck.slackmacgap"],
          sites: ["x.com"],
          categoryIds: [],
          curtain: true,
        },
        effective: { apps: ["com.tinyspeck.slackmacgap"], sites: ["x.com"] },
        art: { folder: "/Users/private/art", museum: true, intervalSec: 300 },
      },
      startedAt: Date.now(),
      accumulatedMs: 0,
      runningSince: Date.now(),
      endsAt: Date.now() + 1_200_000,
      snoozeUntil: null,
      blockedCount: 0,
      endedAt: null,
      reason: null,
      curtainVisible: true,
      warnings: [],
    };

    // Reject unknown keys and both presetId + config
    const bad1 = await handleApiRequest({ v: 1, requestId: randomUUID(), action: "status", extra: true }, dir, {});
    assert.deepEqual(bad1.ok, false);
    if (!bad1.ok) assert.equal(bad1.error, "invalid");

    const bad2 = await handleApiRequest(
      {
        v: 1,
        requestId: randomUUID(),
        action: "start",
        presetId: "morning-journal-20m",
        config: fakeState.plan.config,
      },
      dir,
      {},
    );
    assert.equal(bad2.ok, false);

    // Reject self-callback
    const badCallback = await handleApiRequest(
      {
        v: 1,
        requestId: randomUUID(),
        action: "status",
        callbackLaunchOptions: { ownerOrAuthorName: "aesadde", extensionName: "deep-work-focus", name: "focus-api" },
      },
      dir,
      {},
    );
    assert.equal(badCallback.ok, false);

    // Valid start with callback
    const res1 = await handleApiRequest(
      {
        v: 1,
        requestId: reqId,
        action: "start",
        presetId: "morning-journal-20m",
        callbackLaunchOptions: {
          ownerOrAuthorName: "thirdparty",
          extensionName: "dashboard",
          name: "receive-focus",
        },
      },
      dir,
      {},
      {
        start: async () => {
          startCalls += 1;
          return { status: "acked", ack: { v: 1, requestId: reqId, ok: true, state: fakeState } };
        },
        deliverCallback: async (_opts, result) => {
          callbacks.push(result);
        },
      },
    );
    assert.equal(res1.ok, true);
    assert.equal(startCalls, 1);
    assert.equal(callbacks.length, 1);

    // Verify response excludes goal, rules, scripts, and local paths
    const serialized = JSON.stringify(res1);
    assert.equal(serialized.includes("Secret Personal Goal"), false);
    assert.equal(serialized.includes("/Users/private/art"), false);
    assert.equal(serialized.includes("x.com"), false);

    // Replay same requestId + same payload returns cached result without calling start again
    const resReplay = await handleApiRequest(
      { v: 1, requestId: reqId, action: "start", presetId: "morning-journal-20m" },
      dir,
      {},
      {
        start: async () => {
          startCalls += 1;
          throw new Error("Should not re-execute on replay");
        },
      },
    );
    assert.deepEqual(resReplay, res1);
    assert.equal(startCalls, 1);

    // Reuse same requestId with DIFFERENT payload is rejected as invalid
    const resMismatch = await handleApiRequest(
      { v: 1, requestId: reqId, action: "start", presetId: "deep-work-150m" },
      dir,
      {},
    );
    assert.equal(resMismatch.ok, false);
    if (!resMismatch.ok) assert.equal(resMismatch.error, "invalid");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("API delivers invalid requests to valid callbacks and refuses nested callbacks", async () => {
  const dir = makeTempDir();
  try {
    const results: ResultV1[] = [];
    const opts = { ownerOrAuthorName: "consumer", extensionName: "dashboard", name: "receive", type: "userInitiated" };
    const adapter = {
      deliverCallback: async (_: unknown, r: ResultV1) => {
        results.push(r);
        throw new Error("Consumer unavailable");
      },
    };
    const req = { v: 1, requestId: randomUUID(), action: "status", callbackLaunchOptions: opts };
    const invalid = await handleApiRequest({ ...req, extra: true }, dir, {}, adapter);
    assert.deepEqual(results, [{ v: 1, requestId: req.requestId, ok: false, error: "invalid" }]);
    assert.deepEqual(invalid, results[0]);
    const nested = await handleApiRequest(
      { ...req, callbackLaunchOptions: { ...opts, context: { callbackLaunchOptions: opts } } },
      dir,
      {},
      adapter,
    );
    assert.equal(nested.ok, false);
    assert.equal(results.length, 1);
    const status = await handleApiRequest(req, dir, {}, adapter);
    assert.deepEqual(status, { v: 1, requestId: req.requestId, ok: true, status: null });
    assert.equal(results.length, 2);
    const mismatch = await handleApiRequest({ ...req, action: "cancel" }, dir, {});
    assert.deepEqual(mismatch, { v: 1, requestId: req.requestId, ok: false, error: "invalid" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("concurrent duplicate toggles share one outcome, uncertain requests never retry", async () => {
  const dir = makeTempDir();
  try {
    let calls = 0;
    const req = { v: 1, requestId: randomUUID(), action: "toggle" };
    const run = () =>
      handleApiRequest(
        req,
        dir,
        {},
        {
          start: async () => {
            calls++;
            await new Promise((resolve) => setTimeout(resolve, 75));
            return { status: "acked", ack: { v: 1, requestId: randomUUID(), ok: false, error: "busy" } };
          },
        },
      );
    const [first, second] = await Promise.all([run(), run()]);
    assert.deepEqual(first, { v: 1, requestId: req.requestId, ok: false, error: "busy" });
    assert.deepEqual(second, first);
    assert.equal(calls, 1);
    req.requestId = randomUUID();
    await handleApiRequest(
      req,
      dir,
      {},
      { start: async () => ({ status: "timeout", requestId: randomUUID(), latestState: null }) },
    );
    assert.deepEqual(await run(), { v: 1, requestId: req.requestId, ok: false, error: "unavailable" });
    assert.equal(calls, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("overlapping drains dispatch external targets in order and record log failures", async () => {
  const dir = makeTempDir();
  try {
    await saveHook(dir, {
      name: "External",
      enabled: true,
      event: "onCancel",
      target: { kind: "extension", ownerOrAuthorName: "other", extensionName: "timer", name: "receive" },
    });
    await saveHook(dir, {
      name: "Link",
      enabled: true,
      event: "onCancel",
      target: { kind: "deeplink", url: "raycast://extensions/other/timer/receive" },
    });
    const sessionId = randomUUID();
    const event = {
      v: 1,
      eventId: sessionId + "-2",
      sessionId,
      rev: 2,
      at: Date.now(),
      event: "onCancel",
      goal: "Test",
      elapsedMs: 1000,
      blockedCount: 0,
    };
    writeAtomicJson(path.join(supportPaths(dir).events, event.eventId + ".json"), event);
    const order: string[] = [];
    const drain = () =>
      drainPendingEvents(
        dir,
        { sessionLog: true },
        {
          launchExtension: async (target) => {
            assert.deepEqual(target.event, event);
            await new Promise((resolve) => setTimeout(resolve, 30));
            order.push(target.name);
          },
          openDeeplink: async (url) => {
            order.push(url);
          },
        },
      );
    await Promise.all([drain(), drain()]);
    assert.deepEqual(order, ["receive", "raycast://extensions/other/timer/receive"]);
    assert.ok(listHookDeliveryRecords(dir).some((rec) => rec.hookId === "session-log" && rec.status === "failed"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
