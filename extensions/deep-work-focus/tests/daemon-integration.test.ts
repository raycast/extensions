import { binary } from "./swift-runner.ts";
import { checkPermissions } from "../src/lib/permissions.ts";
import { handleApiRequest } from "../src/lib/api.ts";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { recoverSession, writeAtomicJson, inspectSession, sendControl, startSession } from "../src/lib/ipc.ts";
import { listPendingEvents } from "../src/lib/hooks.ts";
import type { Plan } from "../src/lib/types.ts";

process.env.DEEP_WORK_FOCUS_TEST_DISABLE_WAKE = "1";
const integration = binary ? test : test.skip;

integration("Swift returns a read-only permission report without session arguments", async () => {
  assert.ok(await checkPermissions());
});

function makePlan(goal: string, durationMin: number | null): Plan {
  return {
    config: {
      goal,
      durationMin,
      mode: "block",
      apps: [],
      sites: [],
      categoryIds: [],
      curtain: false,
    },
    effective: { apps: [], sites: [] },
    art: { folder: null, museum: false, intervalSec: 300 },
  };
}

integration("daemon handles start, busy rejection, pause/resume, stale edit, snooze, and completion", async () => {
  const supportDir = fs.mkdtempSync(path.join(os.tmpdir(), "deep-work-focus-daemon-it-"));
  let daemonPid: number | null = null;
  try {
    // 1. Start session
    const started = await startSession(supportDir, makePlan("Integration Focus", 25));
    assert.equal(started.status, "acked");
    assert.equal(started.ack.ok, true);
    if (!started.ack.ok) return;
    const sid = started.ack.state.id;
    assert.equal(started.ack.state.rev, 1);
    assert.equal(started.ack.state.phase, "running");

    // Verify health heartbeat was written
    const snap1 = inspectSession(supportDir);
    assert.equal(snap1.active, true);
    assert.equal(snap1.healthy, true);
    daemonPid = snap1.health?.pid ?? null;
    assert.ok(daemonPid && daemonPid > 0);

    // 2. Simultaneous second start must be rejected with busy
    const competing = await startSession(supportDir, makePlan("Competing", 15));
    assert.equal(competing.status, "acked");
    assert.equal(competing.ack.ok, false);
    if (!competing.ack.ok) assert.equal(competing.ack.error, "busy");

    // 3. Pause + redundant pause (no rev bump) + Resume
    const paused = await sendControl(supportDir, sid, { op: "pause" });
    assert.equal(paused.status, "acked");
    assert.equal(paused.ack.ok, true);
    if (!paused.ack.ok) return;
    assert.equal(paused.ack.state.phase, "paused");
    const pausedRev = paused.ack.state.rev;

    const repeatPause = await sendControl(supportDir, sid, { op: "pause" });
    assert.equal(repeatPause.status, "acked");
    assert.equal(repeatPause.ack.ok, true);
    if (repeatPause.ack.ok) assert.equal(repeatPause.ack.state.rev, pausedRev);

    const resumed = await sendControl(supportDir, sid, { op: "resume" });
    assert.equal(resumed.status, "acked");
    assert.equal(resumed.ack.ok, true);
    if (!resumed.ack.ok) return;
    assert.equal(resumed.ack.state.phase, "running");

    // 4. Stale edit rejected; valid edit succeeds
    const staleEdit = await sendControl(supportDir, sid, {
      op: "edit",
      plan: makePlan("Should Fail", 30),
      expectedRev: 1,
    });
    assert.equal(staleEdit.status, "acked");
    assert.equal(staleEdit.ack.ok, false);
    if (!staleEdit.ack.ok) assert.equal(staleEdit.ack.error, "stale");

    const validEdit = await sendControl(supportDir, sid, {
      op: "edit",
      plan: makePlan("Updated Goal", 45),
      expectedRev: resumed.ack.state.rev,
    });
    assert.equal(validEdit.status, "acked");
    assert.equal(validEdit.ack.ok, true);
    if (validEdit.ack.ok) {
      assert.equal(validEdit.ack.state.plan.config.goal, "Updated Goal");
      assert.equal(validEdit.ack.state.plan.config.durationMin, 45);
    }

    // 5. Snooze succeeds without pausing time
    const snoozed = await sendControl(supportDir, sid, { op: "snooze" });
    assert.equal(snoozed.status, "acked");
    assert.equal(snoozed.ack.ok, true);
    if (snoozed.ack.ok) {
      assert.ok(snoozed.ack.state.snoozeUntil && snoozed.ack.state.snoozeUntil > Date.now());
      assert.equal(snoozed.ack.state.phase, "running");
    }

    // 6. Complete cleanly and verify terminal snapshot + events
    const completed = await sendControl(supportDir, sid, { op: "complete" });
    assert.equal(completed.status, "acked");
    assert.equal(completed.ack.ok, true);
    if (completed.ack.ok) {
      assert.equal(completed.ack.state.phase, "completed");
      assert.equal(completed.ack.state.reason, "complete");
    }

    // Wait briefly for daemon exit
    await new Promise((r) => setTimeout(r, 250));
    const snapEnd = inspectSession(supportDir);
    assert.equal(snapEnd.active, false);
    assert.equal(snapEnd.state?.phase, "completed");

    // Verify daemon process exited cleanly
    if (daemonPid) {
      let alive = true;
      try {
        process.kill(daemonPid, 0);
      } catch {
        alive = false;
      }
      assert.equal(alive, false, "Daemon process should have exited after session completion");
    }

    // Verify durable events: onStart, onPause, onResume, onComplete (no events for edit or snooze)
    const events = listPendingEvents(supportDir).map((e) => e.event.event);
    assert.deepEqual(events, ["onStart", "onPause", "onResume", "onComplete"]);
  } finally {
    const snapshot = inspectSession(supportDir);
    if (snapshot.active && snapshot.state) await sendControl(supportDir, snapshot.state.id, { op: "cancel" });
    fs.rmSync(supportDir, { recursive: true, force: true });
  }
});

integration("unknown snapshots and invalid pending records are preserved on launch", async () => {
  for (const file of ["session.json", "pending-event.json"]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deep-work-focus-invalid-"));
    try {
      const target = path.join(dir, file);
      writeAtomicJson(target, { v: 2 });
      const outcome = await startSession(dir, makePlan("Future state", 25));
      assert.equal(outcome.status, "acked");
      assert.equal(outcome.ack.ok, false);
      assert.deepEqual(JSON.parse(fs.readFileSync(target, "utf8")), { v: 2 });
      assert.deepEqual(listPendingEvents(dir), []);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

integration("recovery finishes interrupted pause publication without a second start", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deep-work-focus-recovery-"));
  const id = randomUUID();
  const at = Date.now();
  try {
    const state = {
      v: 1,
      id,
      rev: 1,
      phase: "running",
      plan: makePlan("Recovery", null),
      startedAt: at - 1000,
      accumulatedMs: 0,
      runningSince: at - 1000,
      endsAt: null,
      snoozeUntil: null,
      blockedCount: 0,
      endedAt: null,
      reason: null,
      curtainVisible: false,
      warnings: [],
    };
    const event = {
      v: 1,
      sessionId: id,
      eventId: id + "-2",
      rev: 2,
      at,
      event: "onPause",
      goal: "Recovery",
      elapsedMs: 1000,
      blockedCount: 0,
    };
    writeAtomicJson(path.join(dir, "session.json"), state);
    writeAtomicJson(path.join(dir, "pending-event.json"), {
      v: 1,
      event,
      state: { ...state, rev: 2, phase: "paused", accumulatedMs: 1000, runningSince: null },
    });
    const recovery = await recoverSession(dir, id);
    assert.equal(recovery.ok, true);
    assert.equal(recovery.state?.phase, "paused");
    assert.equal(fs.existsSync(path.join(dir, "pending-event.json")), false);
    assert.deepEqual(
      listPendingEvents(dir).map(({ event }) => event),
      [event],
    );
    const cancel = await sendControl(dir, id, { op: "cancel" });
    assert.equal(cancel.status, "acked");
    assert.equal(cancel.ack.ok, true);
    assert.equal(inspectSession(dir).state?.reason, "cancel");
  } finally {
    if (inspectSession(dir).active) await sendControl(dir, id, { op: "cancel" });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

integration("simultaneous starts accept one session and publish one start event", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deep-work-focus-race-"));
  try {
    const outcomes = await Promise.all(["One", "Two"].map((goal) => startSession(dir, makePlan(goal, 25))));
    assert.deepEqual(outcomes.map((o) => (o.status === "acked" ? (o.ack.ok ? "ok" : o.ack.error) : o.status)).sort(), [
      "busy",
      "ok",
    ]);
    assert.deepEqual(
      listPendingEvents(dir).map((e) => e.event.event),
      ["onStart"],
    );
  } finally {
    const snapshot = inspectSession(dir);
    if (snapshot.active && snapshot.state) await sendControl(dir, snapshot.state.id, { op: "cancel" });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

integration("provider drives the compiled daemon, including replay, stop alias and idle status", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deep-work-focus-provider-"));
  const call = (action: string, requestId: string = randomUUID()) =>
    handleApiRequest({ v: 1, requestId, action }, dir, { museumArt: false });
  try {
    const idle = await call("status");
    assert.ok(idle.ok && idle.status === null);
    assert.equal(fs.existsSync(path.join(dir, "engine.lock")), false);
    const started = await call("start");
    assert.ok(started.ok && started.status?.phase === "running");
    const pauseId = randomUUID();
    const paused = await call("pause", pauseId);
    assert.ok(paused.ok && paused.status?.phase === "paused");
    const resumed = await call("resume");
    assert.ok(resumed.ok && resumed.status?.phase === "running");
    assert.deepEqual(await call("pause", pauseId), paused);
    assert.equal(inspectSession(dir).state?.phase, "running");
    const stopped = await call("stop");
    assert.ok(stopped.ok && stopped.status === null);
    assert.equal(inspectSession(dir).state?.reason, "complete");
    assert.deepEqual(
      listPendingEvents(dir).map((e) => e.event.event),
      ["onStart", "onPause", "onResume", "onComplete"],
    );
  } finally {
    const snapshot = inspectSession(dir);
    if (snapshot.active && snapshot.state) await sendControl(dir, snapshot.state.id, { op: "cancel" });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
