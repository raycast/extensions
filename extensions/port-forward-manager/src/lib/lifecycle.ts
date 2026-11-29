import type { TunnelStatus } from "../types";

/**
 * SSH lifecycle decisions — pure (no fs, child_process, LocalStorage, timers,
 * or Math.random inside the tested functions) so the runtime-event honesty
 * fixes (bugfix-wave-1 #6/#7/#8 + routed items A/B) are unit-testable.
 * src/ssh.ts wires these to the live process table.
 */

/* ------------------------------------------------------------------ */
/* Backoff (#8)                                                         */
/*                                                                     */
/* The menu-bar process relaunches every ~30s and DIES each time — an  */
/* in-process timer alone means the real retry cadence is "every       */
/* relaunch", not the backoff curve. `nextRetryAtFor` computes the      */
/* epoch persisted alongside `attempts` (same updateTunnels merge      */
/* write — no new RMW site); `retryGate` honors it on mount: inside    */
/* the backoff window the tunnel simply doesn't spawn this relaunch —  */
/* the relaunch cadence itself IS the scheduler.                       */
/* ------------------------------------------------------------------ */

/** Delay curve: 2s, 4s, 8s, 16s, 32s, then capped at 60s (+caller jitter). */
export function backoffMs(attempt: number): number {
  return Math.min(2_000 * 2 ** (attempt - 1), 60_000);
}

/**
 * Persisted retry deadline for a failed attempt.
 * `jitterMs` is INJECTED by the caller (production: Math.random()*500;
 * tests: fixed) — this function must stay deterministic.
 */
export function nextRetryAtFor(
  attempt: number,
  now: number,
  jitterMs: number,
): number {
  return now + backoffMs(attempt) + Math.floor(jitterMs);
}

export type RetryGate =
  /** enabled, under cap, no pending backoff → the caller may spawn. */
  | { kind: "spawn-now" }
  /**
   * `nextRetryAt` lies in the future → suppress spawn THIS mount/timer-fire;
   * a later relaunch after the deadline spawns it (the 30s cadence is the
   * scheduler — no in-process catch-up timer is installed).
   */
  | { kind: "wait"; retryAt: number }
  /** attempts >= maxAttempts (cap-10 durable across restarts) → no spawn. */
  | { kind: "suppress-failed" }
  /** #12: corrupt placeholder — never spawnable, never touched. */
  | { kind: "corrupt-skip" }
  /** disabled → never spawned by the manager paths. */
  | { kind: "skip-disabled" };

/**
 * The single spawn gate shared by startManager loop-1 and ensureRunning.
 * The reconnect-timer fire path is deliberately UNGATED — the timer IS the
 * retry (it fires at the same delay that was persisted); re-gating on fire
 * could cancel a legitimate retry landing inside the jitter pad. Its only
 * re-check is the fresh registry read inside claimOrClearEntry, which
 * suppresses the spawn when another process already runs a live ssh.
 *
 * `attempts <= 0` short-circuits the backoff check: persistAttempts(0) —
 * toggle-on user reset AND the 20s-stability reset — always clears
 * nextRetryAt in the same merged write, so `attempts:0 + future nextRetryAt`
 * can only be a torn/stale combination. Treating attempts:0 as "user intent /
 * fresh start" overrides a stale backoff deadline instead of wedging the
 * tunnel until it expires.
 */
export function retryGate(input: {
  enabled: boolean;
  corrupt?: string;
  attempts: number;
  nextRetryAt?: number;
  now: number;
  maxAttempts: number;
}): RetryGate {
  if (input.corrupt) return { kind: "corrupt-skip" };
  if (!input.enabled) return { kind: "skip-disabled" };
  if (input.attempts >= input.maxAttempts) return { kind: "suppress-failed" };
  if (
    input.attempts > 0 &&
    input.nextRetryAt !== undefined &&
    input.now < input.nextRetryAt
  ) {
    return { kind: "wait", retryAt: input.nextRetryAt };
  }
  return { kind: "spawn-now" };
}

/* ------------------------------------------------------------------ */
/* Status honesty (#7 + routed item A)                                  */
/*                                                                     */
/* "running" is a CLAIM — it may only be emitted on evidence:          */
/*  - the process stayed alive ≥20s past spawn (past the 10s            */
/*    ConnectTimeout — connect success/failure is observable by then),  */
/*  - or pid-alive + cmdline identity match (adopt path — the ssh is    */
/*    verifiably ours and still alive).                                */
/* The 'spawn' child event only proves the OS forked ssh — auth can     */
/* still hang or fail — so it maps to "connecting".                    */
/*                                                                     */
/* RESIDUAL (bounded, documented): a pre-auth/banner-less hang or a     */
/* connect-then-idle hang is indistinguishable statically — ssh flags   */
/* are byte-invariant (no banner timeout may be added) and ServerAlive  */
/* only applies post-connection. A tunnel that stays alive ≥20s while   */
/* actually hung is labeled "running" until the process exits. No port  */
/* probing and no stderr parsing — stderr goes to a file fd and is not  */
/* a health contract.                                                   */
/* ------------------------------------------------------------------ */

export function spawnEventStatus(): TunnelStatus {
  return "connecting";
}

/** Verified stable (alive ≥20s past spawn) — the only in-process "running" evidence point. */
export function stabilizedStatus(): TunnelStatus {
  return "running";
}

/**
 * Status emitted when a pidfile entry disposition is adopt/keep (routed item
 * A — these outcomes used to emit NOTHING, so the UI showed "stopped" for a
 * live tunnel up to 30s):
 *  - adopt: pid alive + identity verified → "running" (evidence).
 *  - keep:  pid alive but `ps` failed → identity unverifiable — the honest
 *           non-claim is "connecting" (the model has no "unknown" status and
 *           no new status value may be added — index.tsx statusFor is Unit
 *           C2's scope).
 */
export function entryEventStatus(action: "adopt" | "keep"): TunnelStatus {
  return action === "adopt" ? "running" : "connecting";
}

/* ------------------------------------------------------------------ */
/* Adopted-pid supervision (#6)                                         */
/*                                                                     */
/* An adopted ssh is NOT our child — no 'exit' event exists. The        */
/* supervisor polls liveness + identity; the verdict below is the pure  */
/* decision each poll makes.                                          */
/* ------------------------------------------------------------------ */

export type AdoptedPollVerdict =
  /** pid alive AND cmdline still matches this tunnel's spawn identity → keep watching. */
  | { kind: "still-ours" }
  /**
   * pid dead, OR alive but cmdline no longer matches our identity (OS pid
   * reuse — our ssh died and a foreign process took the pid) → route through
   * the same semantics as handleExit (emit + conditional deleteIf +
   * scheduleReconnect honoring stoppedByUser/enabled). Never signal the pid:
   * identity loss means it may be foreign.
   */
  | { kind: "lost" }
  /**
   * pid alive but `ps` failed → identity unverifiable this tick. Keep
   * watching (conservative — same shape as entryDisposition "keep"): a
   * transient ps failure must not declare a live tunnel dead and trigger a
   * duplicate spawn that EADDRINUSEs while the real ssh holds the port.
   */
  | { kind: "inconclusive" };

export function adoptedPollVerdict(
  alive: boolean,
  cmdlineStillMatches: boolean | null,
): AdoptedPollVerdict {
  if (!alive) return { kind: "lost" };
  if (cmdlineStillMatches === null) return { kind: "inconclusive" };
  return cmdlineStillMatches ? { kind: "still-ours" } : { kind: "lost" };
}

/* ------------------------------------------------------------------ */
/* Unload-time death accounting (Greptile fix — cap-10 across relaunch). */
/*                                                                      */
/* handleExit only runs in-process: an ssh that dies while NO command   */
/* is loaded is never counted — the next mount reaps a dead-pid registry */
/* record and respawns under the STALE persisted attempt count, so a    */
/* tunnel that kept dying across relaunches could burn forever without  */
/* reaching cap-10. startManager's dead-pid reap now counts the death:  */
/* `unloadDeathCount` is the pure accounting decision — persisted       */
/* attempts + 1 (clamped at the cap), classified so the caller can      */
/* report "failed" honestly when the death tips the tunnel over the cap. */
/* Only ENABLED tunnels count — consistent with handleExit, which skips  */
/* reconnect accounting for a disabled tunnel entirely.                 */
/* ------------------------------------------------------------------ */

export type UnloadDeathCount =
  /** disabled tunnel, or nothing to account — no attempts change. */
  | { kind: "none" }
  /** death counted, still under cap → respawn may proceed through retryGate. */
  | { kind: "counted"; attempts: number }
  /** death counted INTO the cap → no respawn; caller reports failed-at-cap. */
  | { kind: "capped"; attempts: number };

/**
 * Attempt count for an enabled tunnel whose registry pid is dead at mount
 * (the death was never seen by any handleExit). Returns `none` when the
 * tunnel is disabled — a disabled tunnel's death is not a retry failure
 * (same boundary as handleExit's `!tunnel.enabled → return`).
 */
export function unloadDeathCount(input: {
  enabled: boolean;
  attempts: number;
  maxAttempts: number;
}): UnloadDeathCount {
  if (!input.enabled) return { kind: "none" };
  const attempts = Math.min(input.attempts + 1, input.maxAttempts);
  return attempts >= input.maxAttempts
    ? { kind: "capped", attempts }
    : { kind: "counted", attempts };
}

/* ------------------------------------------------------------------ */
/* Adopted-tunnel stability reset (Greptile round-2 — attempts-reset      */
/* evidence parity).                                                      */
/*                                                                      */
/* The spawn path's stableTimer resets attempts→0 after ≥stableMs of    */
/* demonstrated liveness — but that evidence point existed ONLY for     */
/* fresh spawns. An ADOPTED ssh (already alive ≥ stableMs by definition */
/* of still running, or surviving to it inside supervision) earned the  */
/* identical evidence yet kept its stale persisted count — a healthy    */
/* tunnel could hit cap-10 purely through unload-time death accounting. */
/*                                                                      */
/* The decision below applies the SAME evidence standard to adoption:   */
/* elapsed ≥ stableMs → reset now; younger → arm the remainder; no      */
/* trustworthy timestamp → no opinion (bounded: never reset without     */
/* evidence). The wiring (attempts.set + persistAttempts + timer) stays */
/* in ssh.ts — this module owns only the pure verdict.                  */
/* ------------------------------------------------------------------ */

export type AdoptedStabilityReset =
  /** adopted ssh already outlived the stability window → reset attempts to 0 now. */
  | { kind: "reset" }
  /** adopted ssh younger than the window → arm a one-shot timer for the remaining ms. */
  | { kind: "arm"; delayMs: number }
  /** no trustworthy startedAt → no reset evidence; keep the persisted count. */
  | { kind: "none" };

/**
 * Stability-reset verdict for one adoption. `startedAt` = PidRecord epoch ms
 * (undefined when the ISO parse failed — sinceFromStartedAt). A future
 * startedAt (clock skew) is treated as elapsed 0 — arm the full window
 * rather than reset on unverifiable evidence.
 */
export function adoptedStabilityReset(input: {
  startedAt?: number;
  now: number;
  stableMs: number;
}): AdoptedStabilityReset {
  if (input.startedAt === undefined || !Number.isFinite(input.startedAt)) {
    return { kind: "none" };
  }
  const elapsed = Math.max(0, input.now - input.startedAt);
  return elapsed >= input.stableMs
    ? { kind: "reset" }
    : { kind: "arm", delayMs: input.stableMs - elapsed };
}

/* ------------------------------------------------------------------ */
/* 'error'-event disposition (routed item B)                            */
/*                                                                     */
/* child 'error' does NOT prove death (post-fork errors exist). The old  */
/* path deleted runtime state + registry entry unconditionally → a     */
/* still-alive pid lost its sole tracker (untracked forwarder).        */
/* ------------------------------------------------------------------ */

export type ErrorDisposition =
  /**
   * `child.pid` undefined — spawn never produced a pid (ENOENT/EMFILE).
   * No pidfile entry was written; handle in place as one failed attempt
   * (existing F3 semantics: scheduleReconnect → backoff/cap-10/toast).
   */
  | { kind: "respawn-scheduled" }
  /**
   * pid still alive (possibly a zombie — signal-0 succeeds on a zombie we
   * parent). Keep the pidfile entry (sole tracker) AND keep the `processes`
   * handle so the real 'exit' event finalizes bookkeeping. Bound: a zombie's
   * exit dispatches on a later event-loop tick; only a never-dying process is
   * the stuck case — and for that, keeping the entry + handle is still the
   * honest state (it IS tracked, just wedged).
   */
  | { kind: "keep-entry-await-exit" }
  /** pid confirmed dead → safe to run the normal exit-finalize path. */
  | { kind: "finalize-exit" };

export function errorDisposition(
  childPid: number | undefined,
  pidAlive: boolean,
): ErrorDisposition {
  if (childPid === undefined) return { kind: "respawn-scheduled" };
  if (pidAlive) return { kind: "keep-entry-await-exit" };
  return { kind: "finalize-exit" };
}
