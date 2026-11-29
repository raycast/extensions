import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adoptedPollVerdict,
  backoffMs,
  entryEventStatus,
  errorDisposition,
  nextRetryAtFor,
  retryGate,
  spawnEventStatus,
  stabilizedStatus,
} from "./lifecycle";

const MAX = 10;
const NOW = 1_700_000_000_000;

function gate(over: Partial<Parameters<typeof retryGate>[0]> = {}) {
  return retryGate({
    enabled: true,
    attempts: 0,
    now: NOW,
    maxAttempts: MAX,
    ...over,
  });
}

// --- #8: nextRetryAtFor — deterministic backoff + injected jitter ---

test("nextRetryAtFor: delay curve + injected jitter, no Math.random inside", () => {
  assert.equal(nextRetryAtFor(1, NOW, 0), NOW + 2_000);
  assert.equal(nextRetryAtFor(2, NOW, 0), NOW + 4_000);
  assert.equal(nextRetryAtFor(5, NOW, 0), NOW + 32_000);
  assert.equal(nextRetryAtFor(9, NOW, 0), NOW + 60_000); // capped
  assert.equal(nextRetryAtFor(1, NOW, 499.9), NOW + 2_000 + 499); // floor
  // two calls with the same seed are identical (determinism)
  assert.equal(nextRetryAtFor(3, NOW, 250), nextRetryAtFor(3, NOW, 250));
});

test("backoffMs: exponential until the 60s cap", () => {
  assert.equal(backoffMs(1), 2_000);
  assert.equal(backoffMs(6), 60_000);
  assert.equal(backoffMs(10), 60_000);
});

// --- #8: retryGate — backoff honored on mount ---

// THE #8 core: a tunnel inside its persisted backoff window must NOT spawn on
// relaunch — the old code respawned every ~30s regardless of backoffDelay.
test("retryGate: future nextRetryAt + attempts>0 → wait (mount does not spawn)", () => {
  const d = gate({ attempts: 3, nextRetryAt: NOW + 10_000 });
  assert.deepEqual(d, { kind: "wait", retryAt: NOW + 10_000 });
});

test("retryGate: nextRetryAt exactly reached / in the past → spawn-now", () => {
  assert.deepEqual(gate({ attempts: 3, nextRetryAt: NOW }), {
    kind: "spawn-now",
  });
  assert.deepEqual(gate({ attempts: 3, nextRetryAt: NOW - 1 }), {
    kind: "spawn-now",
  });
});

test("retryGate: absent nextRetryAt → spawn-now (normal spawn semantics)", () => {
  assert.deepEqual(gate({ attempts: 3, nextRetryAt: undefined }), {
    kind: "spawn-now",
  });
  assert.deepEqual(gate({ attempts: 3 }), { kind: "spawn-now" });
});

// User-intent override: persistAttempts(0) always clears nextRetryAt in the
// same merged write, so attempts:0 + future nextRetryAt is a stale combo —
// a reset (toggle-on / stabilized) must override the stale deadline.
test("retryGate: attempts:0 overrides a stale future nextRetryAt (user reset)", () => {
  assert.deepEqual(gate({ attempts: 0, nextRetryAt: NOW + 60_000 }), {
    kind: "spawn-now",
  });
});

test("retryGate: attempts >= cap → suppress-failed even inside a backoff window", () => {
  assert.deepEqual(gate({ attempts: MAX, nextRetryAt: NOW + 5_000 }), {
    kind: "suppress-failed",
  });
  assert.deepEqual(gate({ attempts: MAX + 5 }), { kind: "suppress-failed" });
});

test("retryGate: corrupt placeholder → corrupt-skip, never spawnable", () => {
  assert.deepEqual(gate({ corrupt: "bad json" }), { kind: "corrupt-skip" });
  // corrupt wins over enabled+backoff state — placeholders are never touched
  assert.deepEqual(
    gate({ corrupt: "x", attempts: 1, nextRetryAt: NOW + 1_000 }),
    { kind: "corrupt-skip" },
  );
});

test("retryGate: disabled → skip-disabled", () => {
  assert.deepEqual(gate({ enabled: false }), { kind: "skip-disabled" });
});

// --- #7: status honesty ---

// THE #7 core: the 'spawn' event only proves the OS forked ssh — it must NOT
// claim "running" (auth can still hang up to ConnectTimeout / pre-auth).
test("spawnEventStatus: spawn event is NOT evidence of a connected tunnel", () => {
  assert.equal(spawnEventStatus(), "connecting");
  assert.notEqual(spawnEventStatus(), "running");
});

test("stabilizedStatus: the ≥20s-alive evidence point is the only spawn-path 'running'", () => {
  assert.equal(stabilizedStatus(), "running");
});

// --- routed item A: adopt/keep emits ---

test("entryEventStatus: adopt → running (pid-alive + identity match IS evidence)", () => {
  assert.equal(entryEventStatus("adopt"), "running");
});

// A live pid with failed `ps` is unverifiable — "running" would be an
// unsupported claim; "connecting" is the honest non-claim (no 5th status).
test("entryEventStatus: keep → connecting (honest non-claim for unverifiable pid)", () => {
  assert.equal(entryEventStatus("keep"), "connecting");
  assert.notEqual(entryEventStatus("keep"), "running");
});

// --- #6: adopted-pid supervision verdict ---

test("adoptedPollVerdict: pid dead → lost (route through exit semantics)", () => {
  assert.deepEqual(adoptedPollVerdict(false, null), { kind: "lost" });
  assert.deepEqual(adoptedPollVerdict(false, false), { kind: "lost" });
});

// THE #6 pid-reuse case: alive but identity lost = our ssh died and a foreign
// process took the pid → treat as death, never as "still running".
test("adoptedPollVerdict: alive but identity no longer matches (pid reuse) → lost", () => {
  assert.deepEqual(adoptedPollVerdict(true, false), { kind: "lost" });
});

test("adoptedPollVerdict: alive + identity still matches → still-ours", () => {
  assert.deepEqual(adoptedPollVerdict(true, true), { kind: "still-ours" });
});

// A transient `ps` failure must not declare a live tunnel dead (duplicate
// spawn → EADDRINUSE while the real ssh holds the port).
test("adoptedPollVerdict: alive + ps failed → inconclusive (keep watching)", () => {
  assert.deepEqual(adoptedPollVerdict(true, null), { kind: "inconclusive" });
});

// --- routed item B: 'error'-event disposition ---

// THE item-B core: 'error' with a live pid must NOT delete the entry/handle —
// the old path ran handleExit → deleteIf under a live ssh = untracked
// forwarder. Keep entry + handle so 'exit' finalizes.
test("errorDisposition: pid still alive → keep-entry-await-exit (no deleteIf under a live pid)", () => {
  assert.deepEqual(errorDisposition(4242, true), {
    kind: "keep-entry-await-exit",
  });
});

test("errorDisposition: pid dead → finalize-exit (normal bookkeeping)", () => {
  assert.deepEqual(errorDisposition(4242, false), { kind: "finalize-exit" });
});

test("errorDisposition: no pid (ENOENT/EMFILE spawn failure) → respawn-scheduled (F3 semantics)", () => {
  assert.deepEqual(errorDisposition(undefined, false), {
    kind: "respawn-scheduled",
  });
  // liveness is irrelevant without a pid — undefined pid always respawn-schedules
  assert.deepEqual(errorDisposition(undefined, true), {
    kind: "respawn-scheduled",
  });
});
