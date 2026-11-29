import { spawn, type ChildProcess } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { environment, showToast, Toast } from "@raycast/api";
import { loadTunnels, updateTunnels } from "./store";
import {
  claimRegistry,
  mutateRegistry,
  readRegistry,
  type PidRecord,
  type PidRegistry,
} from "./lib/pid-registry";
import {
  bindConflictEvidence,
  buildForwardArgs,
  corruptEntryAction,
  entryDisposition,
  foreignClaimProtected,
  getProcessCmd,
  isOurs,
  killPidMatches,
  lsofListenPids,
  nextKillStep,
  portHolderDisposition,
  stopEntryDisposition,
  type BindConflictEvidence,
} from "./lib/ssh-identity";
import {
  adoptedPollVerdict,
  adoptedStabilityReset,
  backoffMs,
  entryEventStatus,
  errorDisposition,
  nextRetryAtFor,
  retryGate,
  spawnEventStatus,
  stabilizedStatus,
  unloadDeathCount,
} from "./lib/lifecycle";
import type { TunnelConfig, TunnelRuntimeEvent } from "./types";

// setup.tsx imports these from "./ssh" — re-export so the lib module stays the
// single owner with no duplicated logic.
export {
  buildForwardArgs,
  getProcessCmd,
  isOurs,
  lsofListenPids,
} from "./lib/ssh-identity";

export const MAX_RECONNECT_ATTEMPTS = 10;

/**
 * Fixed SSH flags per WORKSPACE_PROTOCOL — never prompts:
 * BatchMode=yes forbids password/confirm prompts; StrictHostKeyChecking=accept-new
 * accepts a new host key on first connect.
 */
export const SSH_BASE_ARGS = [
  "-N",
  "-T",
  "-o",
  "BatchMode=yes",
  "-o",
  "StrictHostKeyChecking=accept-new",
  "-o",
  "ConnectTimeout=10",
  "-o",
  "ServerAliveInterval=30",
  "-o",
  "ServerAliveCountMax=3",
  "-o",
  "ExitOnForwardFailure=yes",
] as const;

type StatusListener = (event: TunnelRuntimeEvent) => void;

const pidFilePath = path.join(environment.supportPath, "pforward-pids.json");
const processes = new Map<string, ChildProcess>();
const attempts = new Map<string, number>();
const reconnectTimers = new Map<string, NodeJS.Timeout>();
/**
 * #6: liveness polls for ADOPTED tunnels only — an adopted ssh is not our
 * child, so no 'exit' event exists; without this poll a dead adopted ssh
 * would leave the UI claiming "running" until the next relaunch (≤30s) and
 * nothing would reconnect in-process. Own children have 'exit' events and
 * are never polled.
 */
const adoptedPolls = new Map<string, NodeJS.Timeout>();
/**
 * Poll cadence for adopted-pid supervision. Bounded trade-off: a dead adopted
 * tunnel is detected within ≤5s in-process (vs ≤30s on the next relaunch
 * without supervision); each tick is one signal-0 + one `ps` — cheap enough
 * to run for every adopted tunnel. All timers are unref'd and cleared by
 * stopTunnel / on `lost`.
 */
const ADOPTED_POLL_MS = 5_000;
/**
 * One-shot attempts-reset timers armed by superviseAdopted (Greptile-r2:
 * the adopt path had no stability-reset evidence — the spawn path's
 * stableTimer reset existed only for fresh spawns, so a healthy adopted
 * tunnel could hit cap-10 through repeated unload-time deaths). Lives in
 * a sibling map to adoptedPolls: an adopted ssh younger than STABLE_MS
 * earns the same ≥20s-alive reset once it reaches the window. Cleared
 * everywhere an adoptedPolls entry is cleared (stopTunnel, spawnTunnel's
 * stale-poll clear, superviseAdopted's own `lost` path) — never a stale
 * reset after stop/replace.
 */
const adoptedStableTimers = new Map<string, NodeJS.Timeout>();
/** The ≥20s-alive evidence window — shared by stableTimer and the adopted-tunnel reset. */
const STABLE_MS = 20_000;
let statusListener: StatusListener | null = null;
/** ids intentionally stopped by the user — their later exit event must not auto-reconnect. */
const stoppedByUser = new Set<string>();

// Reads stay a plain fresh read; ALL writes go through mutateRegistry (ops
// applied onto a fresh locked read — finding #4: per-caller RMW snapshots are
// what caused cross-process lost updates).
function readPidRegistry(): PidRegistry {
  return readRegistry(pidFilePath);
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Blocking wait — same Atomics trick the registry lockfile uses (sanctioned precedent). */
function waitSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, ms);
}

/**
 * pid of a STILL-RUNNING tracked child — handle-proof ownership for kill
 * decisions. A child whose 'exit' already dispatched (exitCode/signalCode set)
 * was reaped; its pid may already host a foreign process — never treat that
 * pid as ours (own-child kill skips verification, so this guard is the
 * boundary between "we spawned it" and "OS reused it").
 */
function liveChildPidOf(child: ChildProcess | undefined): number | undefined {
  return child && child.exitCode === null && child.signalCode === null
    ? child.pid
    : undefined;
}

/** Cap on the stderr-tail read used for bind-conflict evidence (#16). */
const STDERR_TAIL_BYTES = 8_192;

/**
 * Read at most the last STDERR_TAIL_BYTES of the per-spawn stderr log
 * (bounded read — the file is also bounded by truncate-on-spawn). ssh's
 * bind errors are always the last lines it writes before ExitOnForward-
 * Failure kills it. Missing/unreadable → "" (no evidence).
 */
function readStderrTail(file: string): string {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, "r");
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, STDERR_TAIL_BYTES);
    if (len <= 0) return "";
    const buf = Buffer.alloc(len);
    const read = fs.readSync(fd, buf, 0, len, size - len);
    return buf.subarray(0, read).toString("utf8");
  } catch {
    return "";
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* already closed */
      }
    }
  }
}

/**
 * #16 wiring: resolve one bind-conflict evidence into a report string —
 * killing a verifiably-ours holder along the way so the scheduled retry
 * binds cleanly. Never signals a foreign/unverifiable holder: the report
 * carries pid + process description instead. The pure decisions live in
 * ssh-identity (bindConflictEvidence / portHolderDisposition).
 */
function describeBindConflict(
  ev: BindConflictEvidence,
  tunnel: TunnelConfig,
): string {
  switch (ev.kind) {
    case "none":
      return "";
    case "remote-bind":
      return `port ${ev.port} already in use on the server (-R bind refused)`;
    case "local-bind": {
      const port = ev.port;
      const pids =
        port !== undefined
          ? lsofListenPids(port)
          : // port not recoverable from stderr — probe each local -L bind
            [
              ...new Set(
                tunnel.ports
                  .filter((p) => p.direction === "L")
                  .flatMap((p) => lsofListenPids(p.local)),
              ),
            ];
      if (pids.length === 0) {
        return `local port ${port ?? "?"} already in use — holder not located`;
      }
      // A holder that is TRACKED — registered in the pid registry (any id:
      // a sibling tunnel's ssh, or this id spawned by another process) or
      // held as an in-memory child — must never be killed: it has an owner
      // whose exit bookkeeping/adopt-poll would respawn it → kill/bind
      // ping-pong between identical-config tunnels. Only a TRULY
      // untracked verifiably-ours ssh is an orphan worth reaping.
      const trackedPids = new Set<number>(
        Object.values(readPidRegistry()).map((r) => r.pid),
      );
      for (const c of processes.values()) {
        if (c.pid !== undefined) trackedPids.add(c.pid);
      }
      const reports: string[] = [];
      let killedOurs = false;
      let unkillableOurs = false;
      for (const pid of pids) {
        if (pid === childPidCurrent(tunnel.id)) continue; // our own exiting/zombie child
        const d = portHolderDisposition(tunnel, pid, getProcessCmd(pid));
        if (d.kind === "ours") {
          if (trackedPids.has(d.pid)) {
            reports.push(`pid ${d.pid} (tracked ssh)`);
            continue;
          }
          // Verified our own ssh with THIS config and owned by NOTHING — an
          // untracked orphan / leftover duplicate: kill so the retry binds
          // cleanly. Foreign-pid confirmed-death semantics (not our child).
          // Bounded: killTree waits ≤~2.5s per holder inside this exit
          // handler — same accepted bound as mount-time stale-pid kills.
          if (killTree(d.pid, { ownChild: false })) {
            killedOurs = true;
          } else {
            unkillableOurs = true;
            reports.push(`pid ${d.pid} (our ssh) survived kill`);
          }
        } else if (d.kind === "foreign") {
          reports.push(`pid ${d.pid} ${d.desc}`);
        } else {
          reports.push(`pid ${d.pid} (unverifiable)`);
        }
      }
      const base = `local port ${port ?? "?"} already in use`;
      if (killedOurs && reports.length === 0 && !unkillableOurs) {
        return `${base} — killed our stale ssh, retrying`;
      }
      if (reports.length === 0) {
        return base; // only holder was our own exiting child — nothing to report
      }
      const prefix = killedOurs
        ? "killed our stale ssh; still held by "
        : "held by ";
      return `${base} — ${prefix}${reports.join("; ")}`;
    }
    case "address-in-use":
      return "address already in use (see stderr log)";
  }
}

/** pid of the CURRENTLY tracked child for id (may be the just-exited/zombie one — excluded from holder reports). */
function childPidCurrent(id: string): number | undefined {
  return processes.get(id)?.pid;
}

function emit(event: TunnelRuntimeEvent): void {
  statusListener?.(event);
}

/**
 * Routed item A: an adopt/keep outcome used to emit NOTHING — the UI could
 * show "stopped" for a live tunnel up to 30s. Emits the honest status
 * (lifecycle.entryEventStatus): adopt → "running" (pid-alive + identity
 * match IS evidence); keep → "connecting" (alive but unverifiable — the
 * non-claim, no 5th status exists).
 */
function emitEntryEvent(
  id: string,
  action: "adopt" | "keep",
  persistedAttempts: number,
  since?: number,
): void {
  emit({
    id,
    status: entryEventStatus(action),
    attempts: persistedAttempts,
    since,
  });
}

/** Epoch ms from an ISO startedAt — NaN-safe (a malformed record yields no "since"). */
function sinceFromStartedAt(startedAt: string): number | undefined {
  const t = Date.parse(startedAt);
  return Number.isFinite(t) ? t : undefined;
}

/**
 * #6: supervise an adopted (verified-ours) pid. The adopted ssh is not our
 * child — no exit event — so an unref'd interval re-checks liveness AND
 * identity every ADOPTED_POLL_MS: alive + `isOurs`-match → keep watching;
 * dead OR alive-but-foreign (pid reuse — our ssh died and a foreign process
 * took the pid) → "lost", routed through the same semantics as handleExit
 * (emit + conditional deleteIf + scheduleReconnect honoring stoppedByUser
 * and enabled — the pid is never signalled: identity loss means it may be
 * foreign). `ps` failure on a live pid → inconclusive this tick (kept).
 * Idempotent per tunnel id (a second adopt replaces the poll).
 *
 * Greptile-r2: adoption now also applies the spawn path's attempts-reset
 * evidence standard — the adopted ssh demonstrably outlives the ≥STABLE_MS
 * window (rec.startedAt) OR is armed to earn it while supervised
 * (adoptedStabilityReset is the pure verdict; the armed timer only fires
 * while THIS poll still owns the id and the adopted pid is still alive,
 * so a stop/replace/death can never be reset on top of).
 */
function superviseAdopted(tunnel: TunnelConfig, rec: PidRecord): void {
  const pid = rec.pid;
  const existing = adoptedPolls.get(tunnel.id);
  if (existing) clearInterval(existing);
  const staleArm = adoptedStableTimers.get(tunnel.id);
  if (staleArm) {
    clearTimeout(staleArm);
    adoptedStableTimers.delete(tunnel.id);
  }
  const reset = () => {
    attempts.set(tunnel.id, 0);
    void persistAttempts(tunnel.id, 0); // same merged write as stableTimer
  };
  const verdict = adoptedStabilityReset({
    startedAt: sinceFromStartedAt(rec.startedAt),
    now: Date.now(),
    stableMs: STABLE_MS,
  });
  if (verdict.kind === "reset") {
    // uptime evidence already exists — same reset stableTimer performs.
    reset();
  } else if (verdict.kind === "arm") {
    const arm = setTimeout(() => {
      adoptedStableTimers.delete(tunnel.id);
      // Fire only while THIS poll still owns the id AND the pid passes the
      // poll's own verdict (adoptedPollVerdict — alive + isOurs identity):
      // a foreign process reusing the pid inside one poll gap (≤ADOPTED_
      // POLL_MS) must not earn a false reset. `ps` failure on a live pid →
      // inconclusive → no reset (same honesty bar as the poll; the arm
      // lapses and supervision keeps re-evaluating liveness each tick).
      const alive = isAlive(pid);
      const cmd = alive ? getProcessCmd(pid) : null;
      const v = adoptedPollVerdict(
        alive,
        alive ? (cmd === null ? null : isOurs(tunnel, cmd)) : null,
      );
      if (adoptedPolls.get(tunnel.id) === timer && v.kind === "still-ours") {
        reset();
      }
    }, verdict.delayMs);
    arm.unref();
    adoptedStableTimers.set(tunnel.id, arm);
  }
  const timer = setInterval(() => {
    const alive = isAlive(pid);
    const cmd = alive ? getProcessCmd(pid) : null;
    // cmd===null on a live pid → ps failed → inconclusive; isOurs needs a
    // string — pass null through so the verdict stays honest.
    const verdict = adoptedPollVerdict(
      alive,
      alive ? (cmd === null ? null : isOurs(tunnel, cmd)) : null,
    );
    if (verdict.kind === "lost") {
      clearInterval(timer);
      adoptedPolls.delete(tunnel.id);
      // Greptile-r2: the armed stability-reset dies with its supervision —
      // a `lost` adopted pid must never be reset on top of.
      const arm = adoptedStableTimers.get(tunnel.id);
      if (arm) {
        clearTimeout(arm);
        adoptedStableTimers.delete(tunnel.id);
      }
      const error = alive
        ? "adopted pid taken by foreign process"
        : "adopted ssh exited";
      emit({
        id: tunnel.id,
        status: "connecting",
        attempts: attempts.get(tunnel.id) ?? tunnel.attempts ?? 0,
        error,
      });
      // Same bookkeeping as a real exit: conditional deleteIf(pid), then
      // stoppedByUser/enabled → scheduleReconnect (carrying the reason —
      // #17: the persisted lastError stays truthful across attempts).
      handleExit(tunnel.id, tunnel, pid, error);
    }
  }, ADOPTED_POLL_MS);
  timer.unref();
  adoptedPolls.set(tunnel.id, timer);
}

/** The spawn claim this process holds (pid = our extension pid, not ssh). */
function spawnClaim(tunnel: TunnelConfig): PidRecord {
  return {
    pid: process.pid,
    startedAt: new Date().toISOString(),
    keyPath: tunnel.keyPath,
    claim: true,
  };
}

/**
 * Release a spawn claim this process placed — used when the spawn path
 * failed BEFORE the real pid record could replace it (sync spawn throw,
 * or 'error' with no pid). Without the release our live+fresh claim
 * suppresses OTHER processes' spawns for up to CLAIM_FRESH_MS.
 * deleteIf(pid=process.pid) matches ONLY our own claim — a real record
 * (child.pid ≠ process.pid) or a re-claim by a newer attempt survives.
 */
function releaseSpawnClaim(id: string): void {
  mutateRegistry(pidFilePath, [
    { kind: "deleteIf", id, expect: { pid: process.pid } },
  ]);
}

/**
 * F8/F9 + atomic spawn claim (Greptile fix): check a tunnel's pidfile entry
 * and — when nothing live stands in the way — CLAIM the id atomically.
 * - entry exists + pid alive + matches this tunnel's ssh -> return the entry (adopt, no duplicate spawn).
 * - entry exists but pid is dead or not ours -> DELETE it, then claim+return null (spawn allowed).
 * - entry absent or a clearable claim -> claim+return null inside the SAME
 *   lockfile critical section the check ran in: only ONE process can win
 *   "no entry → spawn". A live+fresh claim by another process returns the
 *   claim record → the caller suppresses this cycle. A dead/stale claim or
 *   OUR OWN earlier claim is clearable → reclaimable.
 * Never relies on an in-memory snapshot.
 */
function claimOrClearEntry(tunnel: TunnelConfig): PidRecord | null {
  // #10/#4: ONE registry read into a local; the delete is a conditional op
  // (deleteIf pid) applied onto a fresh locked read — a concurrently respawned
  // entry is preserved, never clobbered by a stale snapshot.
  const rec = readPidRegistry()[tunnel.id];
  if (!rec) {
    // Atomic claim: check + claim write share the lock critical section.
    // Clearable = not protected by a live+fresh FOREIGN claim (own claims
    // and dead/stale claims are reclaimable — one gate, same semantics
    // every consumer shares).
    const outcome = claimRegistry(
      pidFilePath,
      tunnel.id,
      spawnClaim(tunnel),
      (cur) =>
        !foreignClaimProtected(cur, process.pid, isAlive(cur.pid), Date.now()),
    );
    if (outcome.kind === "claimed") return null;
    // Held: either a real record landed (spawned by another process in the
    // gap — adopt/verify it next cycle) or a live+fresh foreign claim.
    emitEntryEvent(tunnel.id, "keep", tunnel.attempts ?? 0);
    return outcome.rec;
  }
  // A claim record is NOT a real spawn — its pid is the claiming PROCESS.
  // Feed it only to foreignClaimProtected/claimDisposition, never to
  // isOurs/kill paths.
  if (rec.claim === true) {
    const outcome = claimRegistry(
      pidFilePath,
      tunnel.id,
      spawnClaim(tunnel),
      (cur) =>
        !foreignClaimProtected(cur, process.pid, isAlive(cur.pid), Date.now()),
    );
    if (outcome.kind === "claimed") return null;
    emitEntryEvent(tunnel.id, "keep", tunnel.attempts ?? 0);
    return outcome.rec;
  }
  const alive = isAlive(rec.pid);
  const cmd = alive ? getProcessCmd(rec.pid) : null;
  const disp = entryDisposition(tunnel, rec, alive, cmd);
  // adopt (verified ours) or keep (alive but unverifiable — ps failed): either
  // way the caller must not spawn this cycle and the entry stays on disk.
  if (disp.action === "adopt" || disp.action === "keep") {
    if (
      disp.action === "adopt" &&
      liveChildPidOf(processes.get(tunnel.id)) === rec.pid
    ) {
      // The "adopted" pid is backed by OUR OWN live child (reachable via a
      // reconnect timer that fired after a new spawn landed): the child's
      // own 'spawn'/'exit' handlers own its status — emitting "running"
      // here would jump the #7 evidence bar, and installing an adopted-pid
      // poll on an own child would duplicate its 'exit' event. Suppress the
      // spawn silently.
      return rec;
    }
    emitEntryEvent(
      tunnel.id,
      disp.action,
      tunnel.attempts ?? 0,
      disp.action === "adopt" ? sinceFromStartedAt(rec.startedAt) : undefined,
    );
    if (disp.action === "adopt") {
      // Seed the in-memory curve from PERSISTED attempts (consistent across
      // all adopt sites): a later `lost` continues the curve so cap-10 stays
      // durable across adoptions — an adopted ssh dying IS a new failure.
      attempts.set(tunnel.id, tunnel.attempts ?? 0);
      superviseAdopted(tunnel, rec); // #6
    }
    return rec;
  }
  // F009: entry sống nhưng không khớp config (process CŨ của ta, config đã sửa) → kill trước
  // khi xoá — đồng bộ với startManager loop-1, tránh orphan giữ port.
  if (disp.action === "clear" && disp.killPid !== undefined) {
    // #14: delete chỉ sau khi pid dead — CONFIRMED cho pid ngoài tiến trình,
    // ASSURED (handle-owned) cho chính child ta spawn. Sống sót qua SIGKILL
    // (chỉ xảy ra với foreign pid) → giữ entry + suppress spawn.
    if (
      !killTree(disp.killPid, {
        ownChild: liveChildPidOf(processes.get(tunnel.id)) === disp.killPid,
      })
    )
      return rec;
  }
  mutateRegistry(pidFilePath, [
    { kind: "deleteIf", id: tunnel.id, expect: { pid: rec.pid } },
  ]);
  // Entry cleared — claim BEFORE allowing the spawn: between this delete and
  // our spawn, another process may pass its own check. The atomic claim makes
  // exactly one process win "no entry → spawn".
  const outcome = claimRegistry(
    pidFilePath,
    tunnel.id,
    spawnClaim(tunnel),
    (cur) =>
      !foreignClaimProtected(cur, process.pid, isAlive(cur.pid), Date.now()),
  );
  if (outcome.kind === "claimed") return null;
  emitEntryEvent(tunnel.id, "keep", tunnel.attempts ?? 0);
  return outcome.rec;
}

/**
 * #14: kill a registry pid — semantics split by OWNERSHIP.
 *
 * - Foreign/cross-process pid (default): TERM → verify → KILL → verify —
 *   returns true only when the pid is CONFIRMED dead (signal-0 fails). For a
 *   pid we don't parent, signal-0 observes death correctly (someone else's
 *   event loop reaps it). Callers delete the registry entry ONLY after true;
 *   false = "still alive after SIGKILL" → keep the entry (sole tracking
 *   handle on a live ssh) so a later mount re-evaluates it.
 *
 * - ownChild (pid backed by OUR in-memory ChildProcess handle): no signal-0
 *   verdict is needed OR possible. A killed child of THIS process becomes a
 *   zombie until libuv's waitpid/SIGCHLD reaping runs on an event-loop turn —
 *   a turn that Atomics.wait inside this function would starve → signal-0
 *   keeps succeeding → the verify shape would block the full worst case on
 *   every user stop and still report dead:false. Death is instead ASSURED:
 *   SIGKILL is uncatchable, and a zombie has already released its port/fds.
 *   The 'exit' event finalizes bookkeeping on the next tick.
 *
 * The pre-#14 code fired SIGKILL via setTimeout().unref() — if our process
 * exited inside the 2s window the escalation died with it and a
 * SIGTERM-resistant ssh survived with its entry already deleted (a live ssh
 * with no entry and no handle). Waits are bounded + polled (early exit once
 * the pid dies); the foreign-pid state machine lives in
 * ssh-identity.nextKillStep. Stacked worst case: ~2.5s PER stale
 * verified-ours foreign pid at mount (sequential) — bounded; handle-owned
 * kills never block.
 */
const KILL_POLL_MS = 50;

function killTree(pid: number, opts?: { ownChild?: boolean }): boolean {
  const sig = (signal: NodeJS.Signals) => {
    try {
      process.kill(-pid, signal); // process group (detached -> own pgid)
    } catch {
      try {
        process.kill(pid, signal);
      } catch {
        /* already dead */
      }
    }
  };
  if (opts?.ownChild) {
    // handle-owned: TERM then KILL, assured-dead — no wait (see header).
    sig("SIGTERM");
    sig("SIGKILL");
    return true;
  }
  let sent: string | undefined;
  for (;;) {
    const step = nextKillStep(isAlive(pid), sent);
    if (step.kind === "done") return step.dead;
    sig(step.signal);
    sent = step.signal;
    const deadline = Date.now() + step.waitMs;
    while (isAlive(pid) && Date.now() < deadline) {
      waitSync(Math.min(KILL_POLL_MS, Math.max(0, deadline - Date.now())));
    }
  }
}

/**
 * Counts attempts and schedules a reconnect with backoff; shared by the exit path
 * (handleExit) and the no-pid spawn error (F3). The timer loads a FRESH config from
 * LocalStorage — the tunnel may have been disabled/deleted/edited by another process
 * during backoff.
 */
function scheduleReconnect(
  id: string,
  tunnel: TunnelConfig,
  lastError?: string,
): void {
  const attempt = (attempts.get(id) ?? 0) + 1;
  attempts.set(id, attempt);
  // #8: persist the retry deadline IN THE SAME merged write as attempts (one
  // RMW site) — a future relaunch's retryGate sees it and suppresses spawn
  // until now >= nextRetryAt. The in-process timer below still fires at the
  // same delay for THIS process's lifetime.
  const retryAt =
    attempt < MAX_RECONNECT_ATTEMPTS
      ? nextRetryAtFor(attempt, Date.now(), Math.random() * 500)
      : undefined;
  // #17: lastError rides the same merged write — the give-up path persists
  // it so the menu-bar tooltip can say WHY it failed after relaunch.
  void persistAttempts(id, attempt, retryAt, lastError); // F4

  if (attempt >= MAX_RECONNECT_ATTEMPTS) {
    emit({
      id,
      status: "failed",
      attempts: attempt,
      error: lastError ?? `Tried ${MAX_RECONNECT_ATTEMPTS} times, giving up`,
    });
    // F003: 1 kênh notification (toast) — tránh double spam
    // #17: the give-up toast carries the last failure reason, not just the count.
    void showToast({
      style: Toast.Style.Failure,
      title: `Tunnel "${tunnel.name}" could not connect`,
      message: lastError
        ? `Tried ${MAX_RECONNECT_ATTEMPTS} times — last: ${lastError}`
        : `Tried ${MAX_RECONNECT_ATTEMPTS} times — toggle to retry`,
    });
    return;
  }

  emit({ id, status: "connecting", attempts: attempt, error: lastError });
  // In-process timer uses the SAME delay that was persisted (minus jitter —
  // jitter only pads the persisted deadline so concurrent relaunches don't
  // stampede; the timer may fire slightly before nextRetryAt — that is fine,
  // the retry is not re-gated on fire (see below).
  const timer = setTimeout(async () => {
    reconnectTimers.delete(id);
    if (stoppedByUser.has(id)) return;
    const all = await loadTunnels();
    if (all === null) return; // F-RR4: storage corrupt — không spawn, không tự save
    const fresh = all.find((t) => t.id === id);
    if (!fresh || !fresh.enabled || fresh.corrupt) return;
    // The timer is deliberately UNGATED — it IS the retry; re-gating on fire
    // could cancel a legitimate retry landing inside the jitter pad. The
    // re-check for cross-process races is the fresh registry read inside
    // claimOrClearEntry (a live ssh spawned by another process suppresses
    // this spawn).
    if (claimOrClearEntry(fresh)) return; // a live process already exists (possibly spawned by another process)
    spawnTunnel(fresh);
  }, backoffMs(attempt));
  // unref'd — now safe: the persisted nextRetryAt carries the retry across
  // relaunches, so draining the event loop no longer loses the in-process
  // retry beyond a natural exit.
  timer.unref();
  reconnectTimers.set(id, timer);
}

/**
 * F4: persist attempts to LocalStorage (tunnel.attempts) — attempts are no longer
 * per-process. Previously, every Raycast menu-bar process restart (30s interval)
 * reset attempts to 0 -> infinite retry, the cap-10/toast never fired (real bug).
 * Overwritten when the tunnel stabilizes (reset to 0) or is toggled/deleted.
 */
async function persistAttempts(
  id: string,
  attempt: number,
  nextRetryAt?: number,
  lastError?: string,
): Promise<void> {
  try {
    // #4: merge-on-write — updateTunnels re-loads fresh just before saving and
    // field-diff merges, so a concurrent setup/toggle save for other tunnels
    // (or other fields of this tunnel) survives instead of being clobbered by
    // a stale whole-array write. Corrupt placeholders are never patched.
    //
    // #8: `attempts` and `nextRetryAt` always move TOGETHER in this one
    // mutator — no second RMW site. `undefined` clears the deadline: a reset
    // (attempt 0 — user toggle-on AND the 20s-stability reset) and the
    // cap-10 give-up both erase the backoff window; `JSON.stringify` drops
    // undefined, and the field-diff merge treats it as a real change vs a
    // stored number, so clearing survives mergeTunnels.
    //
    // #17: lastError rides the SAME write (one RMW site): attempt>0 calls
    // carry the reason; the attempt-0 resets pass undefined → field-diff
    // clears it — a stabilized/toggled tunnel doesn't keep a stale error.
    await updateTunnels((all) =>
      all.map((t) =>
        t.id === id && !t.corrupt
          ? { ...t, attempts: attempt, nextRetryAt, lastError }
          : t,
      ),
    );
  } catch {
    /* best effort — never block the main flow */
  }
}

function handleExit(
  id: string,
  tunnel: TunnelConfig,
  childPid: number | undefined,
  lastError?: string,
): void {
  processes.delete(id);
  const rec = readPidRegistry()[id];
  // F1 (cross-process race): the pidfile no longer points at this child, or the entry
  // was deleted/replaced by another process (e.g. the setup command) -> the OLD process's
  // exit must be ignored entirely. Deleting the entry here would clobber the new process's
  // registration/pidfile.
  if (rec === undefined || rec.pid !== childPid) return;
  // #4: conditional delete — remove only if the entry on disk is still THIS child
  // (deleteIf pid); an entry replaced in the meantime is preserved.
  mutateRegistry(pidFilePath, [
    { kind: "deleteIf", id, expect: { pid: childPid } },
  ]);

  if (stoppedByUser.has(id)) {
    // user intentionally stopped it — no reconnect, no attempt count
    stoppedByUser.delete(id);
    return;
  }
  if (!tunnel.enabled) return;

  scheduleReconnect(id, tunnel, lastError);
}

/** Spawn ssh in the background. detached=true so the tunnel survives extension kills (recovered via pidfile). */
export function spawnTunnel(tunnel: TunnelConfig): void {
  if (!tunnel.enabled || tunnel.corrupt) return; // #12: corrupt placeholders are never spawnable
  if (processes.has(tunnel.id)) return; // a process is already running
  stoppedByUser.delete(tunnel.id);
  // F9: a pidfile entry only blocks spawn when the pid is ALIVE and is this tunnel's
  // ssh (adopt). Stale (dead pid) or foreign entries are removed right away, so an
  // enabled tunnel can be spawned.
  if (claimOrClearEntry(tunnel)) return;

  const spawnedAt = Date.now(); // "since" evidence for the stable/adopt emits
  const portArgs = buildForwardArgs(tunnel.ports);
  const args = [
    "-i",
    tunnel.keyPath,
    ...SSH_BASE_ARGS,
    tunnel.host,
    ...portArgs,
  ];

  // F4: initialize attempts from the persisted config (not always 0) — a process
  // restart must not reset the counter; the cap-10 is reachable across restarts.
  attempts.set(tunnel.id, tunnel.attempts ?? 0);
  emit({ id: tunnel.id, status: "connecting", attempts: tunnel.attempts ?? 0 });

  // F7: stderr -> file fd (not a pipe). If the extension is killed, a pipe's read-end
  // closes -> ssh writing stderr later would SIGPIPE -> tunnel dies despite a healthy
  // connection. A file fd stays open when the parent dies, so ssh never SIGPIPEs
  // (the log still records stderr for debugging).
  //
  // stderr-log bound (Unit E): "w" truncates on EVERY spawn — the log can
  // never grow past one ssh process's lifetime of stderr output (bounded by
  // the ssh binary's verbosity, not the extension's uptime). Truncate-on-
  // spawn beats a hard cap here: it needs no bookkeeping and a tail read
  // (bind-conflict evidence, below) always sees the CURRENT spawn's output.
  // Accepted bound: a leftover ssh from a previous spawn still holding the
  // fd open in append mode can interleave lines into the tail — bounded by
  // that ssh's lifetime, and ssh's own messages identify themselves.
  const stderrLogPath = path.join(
    environment.supportPath,
    `ssh-${tunnel.id}.stderr.log`,
  );
  let stderrFd: number | "ignore" | null = null;
  try {
    stderrFd = fs.openSync(stderrLogPath, "w");
  } catch {
    stderrFd = "ignore"; // could not open the file — ignore stderr
  }
  let child: ChildProcess;
  try {
    child = spawn("ssh", args, {
      detached: true,
      stdio: ["ignore", "ignore", stderrFd ?? "ignore"],
    });
  } catch (err) {
    // spawn threw synchronously (invalid args/stdio) — close the fd to avoid a leak, count as 1 failed attempt.
    // Our pre-spawn claim was never replaced by a real record — release it so
    // a live+fresh claim doesn't suppress other processes' spawns for 60s.
    releaseSpawnClaim(tunnel.id);
    if (typeof stderrFd === "number") {
      try {
        fs.closeSync(stderrFd);
      } catch {
        /* already closed */
      }
    }
    emit({
      id: tunnel.id,
      status: "connecting",
      attempts: attempts.get(tunnel.id) ?? 0,
      error: String(err),
    });
    scheduleReconnect(tunnel.id, tunnel, String(err));
    return;
  }
  processes.set(tunnel.id, child);
  // #6: this id now has an in-memory child whose 'exit' event covers death
  // detection — cancel any adopted-pid poll left over from a previous adopt
  // (otherwise a stale poll could later emit "connecting" for a pid that is
  // no longer this tunnel's tracker).
  const stalePoll = adoptedPolls.get(tunnel.id);
  if (stalePoll) {
    clearInterval(stalePoll);
    adoptedPolls.delete(tunnel.id);
  }
  // Same cleanup for a stability-reset arm left by a previous adopt — a
  // fresh spawn's stableTimer owns the reset evidence now.
  const staleArm = adoptedStableTimers.get(tunnel.id);
  if (staleArm) {
    clearTimeout(staleArm);
    adoptedStableTimers.delete(tunnel.id);
  }

  // F5: write the pidfile IMMEDIATELY after spawn() — child.pid is available synchronously,
  // no need to wait for the "spawn" event (the spawn->'spawn' window could leave an
  // unrecorded orphan if killed mid-way). Also store keyPath to verify identity when
  // the config was deleted/edited (F2).
  if (child.pid) {
    // #4: set-op on a fresh locked read — a concurrent delete/write for other
    // tunnel ids is preserved instead of being clobbered by this registration.
    mutateRegistry(pidFilePath, [
      {
        kind: "set",
        id: tunnel.id,
        record: {
          pid: child.pid,
          startedAt: new Date().toISOString(),
          keyPath: tunnel.keyPath,
        },
      },
    ]);
  }

  // Close this child's fd regardless of outcome (prevents fd leaks across many toggles)
  const closeFd = () => {
    if (typeof stderrFd === "number") {
      try {
        fs.closeSync(stderrFd);
      } catch {
        /* already closed */
      }
      stderrFd = null;
    }
  };
  child.once("exit", closeFd);
  child.once("error", closeFd);

  child.on("error", (err) => {
    // Exit/error of an OLD process (already replaced by a newer one) -> ignore entirely.
    // Without this guard, the old process's error/exit would clobber the new process's
    // registration and pidfile -> edit-while-running race (review fix).
    if (processes.get(tunnel.id) !== child) return;
    // Routed item B: 'error' does NOT prove the process died (post-fork
    // errors exist). Never deleteIf the pidfile entry while its pid might
    // still host a live process — the entry is the sole tracker. The pure
    // disposition lives in lifecycle.errorDisposition.
    switch (
      errorDisposition(child.pid, child.pid ? isAlive(child.pid) : false).kind
    ) {
      case "respawn-scheduled":
        // F3 (MAJOR): spawn error with no pid (ENOENT/EMFILE — ssh missing, too many fds).
        // No pidfile entry was written, so handleExit's guard (rec undefined) would return
        // early and leave the UI stuck on "connecting" forever. Handle it in place as one
        // failed attempt -> reconnect loop + cap 10 + toast (like exit).
        // The pre-spawn claim was never replaced by a real record — release it.
        releaseSpawnClaim(tunnel.id);
        processes.delete(tunnel.id);
        if (!tunnel.enabled) return;
        scheduleReconnect(tunnel.id, tunnel, String(err));
        return;
      case "keep-entry-await-exit":
        // pid alive-or-zombie: keep the pidfile entry AND the `processes`
        // handle so the real 'exit' event finalizes bookkeeping (a zombie's
        // exit dispatches on a later tick — only a never-dying process is the
        // stuck case, and for that the entry + handle staying put is still
        // the honest tracked state).
        emit({
          id: tunnel.id,
          status: "connecting",
          attempts: attempts.get(tunnel.id) ?? 0,
          error: `error ${String(err)}`,
        });
        return;
      case "finalize-exit":
        // pid confirmed dead — the 'exit' event may never dispatch for an
        // errored child; finalize bookkeeping through the same path.
        handleExit(tunnel.id, tunnel, child.pid, String(err));
        return;
    }
  });

  child.on("spawn", () => {
    child.unref(); // don't keep the Raycast event loop alive because of the child
    // #7: the 'spawn' event only proves the OS forked ssh — NOT that the
    // tunnel connected (auth may still hang up to the 10s ConnectTimeout, and
    // a pre-auth/banner-less hang is indistinguishable statically: ssh flags
    // are byte-invariant so no banner timeout can be added, and ServerAlive
    // only applies post-connection). So spawn emits "connecting" — the only
    // spawn-path evidence for "running" is staying alive ≥20s (stableTimer
    // below): past ConnectTimeout, enough for connect success/failure to be
    // observable. Residual: a tunnel that stays alive ≥20s while actually
    // hung is labeled "running" until the process exits — we do not invent
    // evidence (no port-probing, no stderr parsing: stderr goes to a file fd
    // and is not a health contract).
    // F4: reset persisted attempts (+ clear nextRetryAt — same merged write)
    // ONLY once the tunnel is stable. A spawned process is not a successful
    // connect: resetting right away would restart from 0 on the next
    // drop, so the cap-10 would never be reached across restarts.
    const stableTimer = setTimeout(() => {
      if (processes.get(tunnel.id) === child) {
        attempts.set(tunnel.id, 0);
        void persistAttempts(tunnel.id, 0);
        emit({
          id: tunnel.id,
          status: stabilizedStatus(),
          attempts: 0,
          since: spawnedAt,
        });
      }
    }, STABLE_MS);
    stableTimer.unref();
    emit({
      id: tunnel.id,
      status: spawnEventStatus(),
      attempts: attempts.get(tunnel.id) ?? 0,
      since: spawnedAt,
    });
  });

  child.on("exit", (code, signal) => {
    // The old process's exit event fires after a new process was already spawned
    // (fast toggle off->on / edit-while-running race): ignore it, clean nothing.
    if (processes.get(tunnel.id) !== child) return;
    const ctx = code ?? (signal ? `signal ${signal}` : "?");
    let error = `exit ${ctx}`;
    // #16: on a code-exit (signal exits are kills — never bind conflicts),
    // check the bounded stderr tail for EADDRINUSE-class evidence. On a
    // local-bind failure, locate the port holder: verifiably ours → kill so
    // the reconnect retry binds cleanly; foreign/unverifiable → report the
    // pid/name honestly, NEVER signal it. Any lsof failure surfaces as
    // "holder not located" — a report, never a guess.
    if (signal === null) {
      const ev = bindConflictEvidence(readStderrTail(stderrLogPath));
      if (ev.kind !== "none") {
        error += `; ${describeBindConflict(ev, tunnel)}`;
      }
    }
    emit({
      id: tunnel.id,
      status: "connecting",
      attempts: attempts.get(tunnel.id) ?? 0,
      error,
    });
    handleExit(tunnel.id, tunnel, child.pid, error);
  });
}

/**
 * Stop a tunnel: kill the right process group(s), remove pidfile + memory state,
 * cancel the reconnect timer.
 * #2: the in-memory child is killed TOO — a clobbered/absent pidfile entry must
 * not strand our spawned ssh forwarding forever with no handle anywhere. The
 * decision lives in ssh-identity.stopEntryDisposition: handle identity
 * (tracked child pid === rec.pid) is first-class kill proof — it needs no `ps`,
 * so it also upgrades `keep` (alive pid + ps failed) to kill when we hold the
 * handle for exactly that pid.
 */
export function stopTunnel(id: string): void {
  stoppedByUser.add(id);
  const child = processes.get(id); // capture BEFORE runtime cleanup drops the handle
  const childPid = liveChildPidOf(child); // undefined once 'exit' dispatched — handle no longer proves ownership
  const rec = readPidRegistry()[id];
  // #2: a tracked in-memory child that is NOT the rec's pid (entry clobbered or
  // absent — old code killed nothing here and stranded a live ssh forever) is
  // killed via handle identity: we spawned it, no cmdline check needed. The
  // kill is handle-owned → assured-dead (SIGKILL uncatchable; a zombie already
  // released its port); the honest post-condition is killed+deleted — the
  // `processes` entry is dropped right after (no survive-SIGKILL case exists
  // for a pid we parent: zombie ≠ alive). When childPid === rec.pid the
  // disposition below covers that kill.
  if (childPid !== undefined && childPid !== rec?.pid)
    killTree(childPid, { ownChild: true });
  // runtime cleanup (was clearRuntime): timers + attempts + handle always
  // cleared — every handle-owned kill above is assured.
  attempts.delete(id);
  const timer = reconnectTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    reconnectTimers.delete(id);
  }
  // #6: adopted-pid supervision must not leak — a user stop ends the poll too
  // (stoppedByUser is already set, but leaving the interval running would
  // keep polling a tunnel the user declared stopped until relaunch).
  const poll = adoptedPolls.get(id);
  if (poll) {
    clearInterval(poll);
    adoptedPolls.delete(id);
  }
  // Same for an armed stability-reset — a user stop cancels every pending
  // reset on this id (no stale reset after stop).
  const arm = adoptedStableTimers.get(id);
  if (arm) {
    clearTimeout(arm);
    adoptedStableTimers.delete(id);
  }
  processes.delete(id);
  if (rec) {
    // rul_256f83b1: a protected live+fresh FOREIGN claim is never deleted —
    // the claimer's spawn is mid-flight and dropping the claim re-opens
    // the duplicate-spawn window it exists to close. No signal is sent
    // either way (a claim pid is never killable — killPidMatches fails on
    // a node argv); the kept entry lets the next relaunch re-evaluate it,
    // and a landed spawn on a stopped tunnel is reaped by loop-2 (existing
    // bound). Dead/stale/own claims flow to the normal disposition below.
    if (foreignClaimProtected(rec, process.pid, isAlive(rec.pid), Date.now())) {
      emit({ id, status: "stopped", attempts: 0 });
      return;
    }
    // F008: identity check trước khi kill — pidfile pid có thể bị OS tái sử dụng cho process
    // lạ; chỉ kill khi khớp identity đã ghi lúc spawn (handle match hoặc killPidMatches).
    // recIsChild → handle identity already proven → ps/isAlive unneeded (alive=true).
    const recIsChild = childPid !== undefined && childPid === rec.pid;
    const alive = recIsChild ? true : isAlive(rec.pid);
    const cmd = alive && !recIsChild ? getProcessCmd(rec.pid) : null;
    const stop = stopEntryDisposition(childPid, rec, alive, cmd);
    if (stop.action === "keep") {
      // keep semantics: alive pid + ps failed + NO handle for that pid →
      // identity unverifiable. No kill, no entry delete (would orphan a
      // possibly-live ssh). Still mark stopped — user intent is authoritative;
      // the kept entry lets a later mount re-adopt/re-verify it.
    } else {
      if (stop.action === "kill-then-delete") {
        // #14: delete chỉ sau khi dead — CONFIRMED (signal-0) for a foreign
        // pid, ASSURED (handle + uncatchable SIGKILL) when we parent it.
        // A foreign pid surviving SIGKILL keeps the entry (sole tracker).
        if (!killTree(stop.pid, { ownChild: recIsChild })) {
          emit({ id, status: "stopped", attempts: 0 });
          return;
        }
      }
      // #4: conditional delete — remove only the entry we actually inspected;
      // a pidfile entry a concurrent spawn just replaced is preserved.
      mutateRegistry(pidFilePath, [
        { kind: "deleteIf", id, expect: { pid: rec.pid } },
      ]);
    }
  }
  emit({ id, status: "stopped", attempts: 0 });
}

/** Ensure an enabled tunnel is running (spawn it if not). */
export function ensureRunning(tunnel: TunnelConfig): void {
  // An in-memory tracked child owns spawn suppression entirely (same guard
  // as spawnTunnel): a child spawned <20s ago is still pre-stable — adopting
  // its registry entry here would emit premature "running" (breaks the #7
  // evidence bar) AND install an adopted-pid poll on an OWN child that
  // already has an 'exit' event. A zombie child also returns early —
  // bounded-correct: its 'exit' dispatches next tick → handleExit →
  // scheduleReconnect; not a wedge.
  if (processes.has(tunnel.id)) return;
  // #8 + F003: the single spawn gate — corrupt placeholders and disabled
  // tunnels never spawn; cap-10 stays durable across restarts; a persisted
  // nextRetryAt in the future suppresses spawn until a later relaunch passes
  // the deadline (the ~30s cadence is the scheduler).
  if (
    retryGate({
      enabled: tunnel.enabled,
      corrupt: tunnel.corrupt,
      attempts: tunnel.attempts ?? 0,
      nextRetryAt: tunnel.nextRetryAt,
      now: Date.now(),
      maxAttempts: MAX_RECONNECT_ATTEMPTS,
    }).kind !== "spawn-now"
  )
    return;
  // #10: ONE registry read into a local (the old code read readPidRegistry()
  // twice in one expression → TypeError if the entry vanished between the two
  // sync reads). Spawn is suppressed on verifiable adopt AND on keep (alive
  // pid, ps failed — spawning would EADDRINUSE while the possibly-live ssh
  // holds the port); a live FOREIGN pid no longer blocks respawn —
  // stale/foreign entries are cleared inside spawnTunnel → claimOrClearEntry.
  const rec = readPidRegistry()[tunnel.id];
  if (rec?.claim === true) {
    // A spawn claim is not an ssh: protected live+fresh foreign claim →
    // another process is mid-spawn (suppress this cycle); dead/stale (or
    // OUR OWN) → fall through to the spawn path where the atomic claim
    // re-evaluates inside the lock.
    if (foreignClaimProtected(rec, process.pid, isAlive(rec.pid), Date.now())) {
      emitEntryEvent(tunnel.id, "keep", tunnel.attempts ?? 0);
      return;
    }
    spawnTunnel(tunnel);
    return;
  }
  const alive = rec ? isAlive(rec.pid) : false;
  const cmd = alive && rec ? getProcessCmd(rec.pid) : null;
  const disp = entryDisposition(tunnel, rec, alive, cmd);
  if (disp.action === "adopt" || disp.action === "keep") {
    // Routed item A: emit the honest status (adopt → running on evidence;
    // keep → connecting, the non-claim) instead of silence.
    emitEntryEvent(
      tunnel.id,
      disp.action,
      tunnel.attempts ?? 0,
      disp.action === "adopt" && rec
        ? sinceFromStartedAt(rec.startedAt)
        : undefined,
    );
    if (disp.action === "adopt" && rec) {
      attempts.set(tunnel.id, tunnel.attempts ?? 0); // persisted curve — see claimOrClearEntry
      superviseAdopted(tunnel, rec); // #6
    }
    return;
  }
  spawnTunnel(tunnel);
}

/**
 * Start the manager when the extension mounts:
 * 1. Read the pidfile — for each enabled tunnel:
 *    - pid alive + matches this tunnel's ssh -> "adopt" (tunnel still forwarding from a
 *      previous session, keep it).
 *    - pid alive but is a different process (OS reused the pid) -> remove the record, do
 *      not kill blindly.
 *    - pid dead -> remove the record; the tunnel will be spawned fresh.
 * 2. Enabled tunnel with no record -> spawn.
 * 3. Disabled tunnel with a leftover record (crash mid-way) -> kill + remove (real orphan cleanup).
 */
export function startManager(
  tunnels: TunnelConfig[],
  listener: StatusListener,
): void {
  statusListener = listener;

  // F8 (complete): never keep an in-memory snapshot to overwrite the disk. Every delete
  // is a fresh read-modify-write: spawnTunnel writes the new entry to disk (fresh read
  // inside), so any write based on a snapshot read BEFORE the spawn would clobber that
  // entry. Multi-stale / leftover-cleanup: a write-now still clobbers if a stale snapshot
  // is reused after the first spawn -> must fresh-read every step.
  for (const tunnel of tunnels) {
    // #12: corrupt placeholder — leave its pidfile entry UNTOUCHED. Deleting it
    // here would orphan a possibly-live ssh (untracked, still holding the port);
    // loop-2 maps the entry id back to this placeholder → not killed as orphan.
    if (tunnel.corrupt) continue;
    const rec = readPidRegistry()[tunnel.id];
    // Attempts the retry gate sees this cycle: normally the persisted count;
    // the dead-pid reap below bumps it for a death that occurred while NO
    // command was loaded (no handleExit ever ran for it).
    let gateAttempts = tunnel.attempts ?? 0;
    if (rec?.claim === true) {
      // A spawn claim is not an ssh — a protected live+fresh foreign claim
      // means another process is mid-spawn for this id; suppress this cycle
      // (it lands or dies bounded). Dead/stale/own claims are cleared so
      // the gate below proceeds.
      if (
        foreignClaimProtected(rec, process.pid, isAlive(rec.pid), Date.now())
      ) {
        emitEntryEvent(tunnel.id, "keep", tunnel.attempts ?? 0);
        continue;
      }
      mutateRegistry(pidFilePath, [
        { kind: "deleteIf", id: tunnel.id, expect: { pid: rec.pid } },
      ]);
    } else if (rec) {
      const alive = isAlive(rec.pid);
      const cmd = alive ? getProcessCmd(rec.pid) : null;
      const disp = entryDisposition(tunnel, rec, alive, cmd);
      if (disp.action === "adopt") {
        // F010: adopt only when the tunnel is still ENABLED (entryDisposition
        // gates adopt on tunnel.enabled — a disabled tunnel's leftover ssh is
        // never reported "running", it is cleared+killed below instead).
        // Routed item A: emit with the PERSISTED attempts (pid-alive +
        // identity match IS evidence for "running") — the old code emitted
        // attempts:0 here; persisted-or-0 is the same honesty bar. The
        // in-memory map is seeded from persisted too (consistent across all
        // adopt sites): a later `lost` continues the persisted curve so
        // cap-10 stays durable across adoptions.
        attempts.set(tunnel.id, tunnel.attempts ?? 0);
        emit({
          id: tunnel.id,
          status: entryEventStatus("adopt"),
          attempts: tunnel.attempts ?? 0,
          since: sinceFromStartedAt(rec.startedAt), // #17: wire startedAt → UI "up since"
        });
        superviseAdopted(tunnel, rec); // #6: no exit event exists for an adopted ssh
        continue;
      }
      if (disp.action === "keep") {
        // Alive pid but ps failed → identity unverifiable: keep the entry, kill
        // nothing, spawn nothing this cycle — a duplicate spawn would
        // EADDRINUSE and a blind delete would orphan a possibly-live ssh.
        // Emit the honest non-claim (connecting) so the UI doesn't show
        // "stopped" for a possibly-live tunnel (routed item A).
        emitEntryEvent(tunnel.id, "keep", tunnel.attempts ?? 0);
        continue;
      }
      if (disp.action === "clear" && disp.killPid !== undefined) {
        // F2: pid alive but doesn't match the current config — an OLD process of ours
        // (config was edited via setup). Kill before removing so it doesn't become an
        // orphan holding the port.
        // #14: survived SIGKILL → keep the entry (sole handle on a live ssh)
        // AND suppress this cycle's spawn — the old ssh may still hold the port.
        if (
          !killTree(disp.killPid, {
            ownChild: liveChildPidOf(processes.get(tunnel.id)) === disp.killPid,
          })
        )
          continue;
      }
      // #4: conditional delete — remove only the stale entry we inspected;
      // a concurrently respawned entry is preserved.
      mutateRegistry(pidFilePath, [
        { kind: "deleteIf", id: tunnel.id, expect: { pid: rec.pid } },
      ]);
      // Greptile fix — unload-time death accounting: a dead pid means the
      // ssh exited while NO command was loaded, so no handleExit ran and
      // the death was never counted. Count it toward persisted attempts
      // BEFORE the retry gate — otherwise cap-10 can never be reached by
      // deaths that happen between the ~30s relaunches. Disabled tunnels
      // are not counted (same boundary as handleExit's enabled gate).
      if (!alive) {
        const counted = unloadDeathCount({
          enabled: tunnel.enabled,
          attempts: tunnel.attempts ?? 0,
          maxAttempts: MAX_RECONNECT_ATTEMPTS,
        });
        if (counted.kind !== "none") {
          gateAttempts = counted.attempts;
          attempts.set(tunnel.id, counted.attempts);
          // Same merged write site as scheduleReconnect — carry the stored
          // deadline/lastError verbatim (field-diff treats unchanged fields
          // as no-ops; a concurrent writer's value survives).
          void persistAttempts(
            tunnel.id,
            counted.attempts,
            tunnel.nextRetryAt,
            tunnel.lastError,
          );
          emit({
            id: tunnel.id,
            status: counted.kind === "capped" ? "failed" : "connecting",
            attempts: counted.attempts,
            error:
              tunnel.lastError ??
              "ssh exited while the menu bar was not running",
          });
        }
      }
    }
    // F003 + #8: single spawn gate — cap-10 stays durable (attempts >= MAX →
    // no auto-respawn; chỉ user toggle reset attempts=0 mới cho chạy lại) AND
    // a persisted nextRetryAt in the future suppresses spawn this relaunch —
    // backoff now survives the ~30s menu-bar relaunch (a later relaunch after
    // the deadline spawns it; the relaunch cadence IS the scheduler — no
    // in-process catch-up timer).
    if (
      retryGate({
        enabled: tunnel.enabled,
        corrupt: tunnel.corrupt,
        attempts: gateAttempts,
        nextRetryAt: tunnel.nextRetryAt,
        now: Date.now(),
        maxAttempts: MAX_RECONNECT_ATTEMPTS,
      }).kind === "spawn-now"
    ) {
      // gateAttempts may exceed tunnel.attempts (dead-pid reap above) — pass
      // the counted config so spawnTunnel seeds the in-memory curve correctly.
      spawnTunnel({ ...tunnel, attempts: gateAttempts });
    }
  }

  // Disabled/deleted tunnels with a leftover pidfile entry (crash mid-way) -> kill orphan.
  // RE-READ the disk (fresh) after loop-1: loop-1 may have spawned and written new entries.
  const remaining = readPidRegistry();
  for (const id of Object.keys(remaining)) {
    const tunnel = tunnels.find((t) => t.id === id);
    // #12: corrupt placeholder — never signal its pid and never delete an
    // entry under a LIVE pid: killing/deleting could orphan a possibly-live
    // ssh whose only crime is a dropped-out config. Registry-hygiene pass
    // (routed Unit E): a DEAD-pid entry is deleted even under a placeholder
    // — a dead pid can never orphan anything, and the conditional deleteIf
    // only removes the exact stale entry we just checked.
    if (tunnel?.corrupt) {
      const cRec = remaining[id];
      if (
        cRec &&
        corruptEntryAction(isAlive(cRec.pid)).action === "delete-stale"
      ) {
        mutateRegistry(pidFilePath, [
          { kind: "deleteIf", id, expect: { pid: cRec.pid } },
        ]);
      }
      continue;
    }
    if (!tunnel || !tunnel.enabled) {
      const rec = remaining[id];
      // rul_256f83b1: a protected live+fresh FOREIGN claim is kept — the
      // claimer's spawn is mid-flight; deleting the claim now re-opens the
      // duplicate-spawn window, and the landed ssh on a disabled/deleted
      // tunnel is reaped next relaunch (existing bound). Skip the emit too
      // — the claim, not a stop, owns this cycle.
      if (
        rec &&
        foreignClaimProtected(rec, process.pid, isAlive(rec.pid), Date.now())
      )
        continue;
      const alive = rec ? isAlive(rec.pid) : false;
      const cmd = alive ? getProcessCmd(rec.pid) : null;
      if (alive && cmd === null) {
        // keep semantics (same defect shape as entryDisposition "keep"): ps
        // failed on an alive pid → no kill, no entry delete this cycle — the
        // next mount re-evaluates it rather than orphaning a live ssh.
        continue;
      }
      // F2/#5: kill identity is ALWAYS the SPAWN-TIME keyPath in the record —
      // never the (possibly edited) current config, and the live pid must be a
      // verifiably-spawned ssh (binary + `-i <key>` + fixed spawn markers —
      // killPidMatches). A loose `includes("ssh")` or substring-only check
      // could kill an unrelated process on OS pid reuse.
      if (alive && rec && killPidMatches(cmd, rec.keyPath)) {
        if (
          !killTree(rec.pid, {
            ownChild: liveChildPidOf(processes.get(id)) === rec.pid,
          })
        )
          continue; // survived SIGKILL → keep the entry
      }
      if (rec) {
        // #4: conditional delete — remove only the entry we evaluated. Reached
        // only when the pid is dead, verified-foreign, or confirmed-killed.
        mutateRegistry(pidFilePath, [
          { kind: "deleteIf", id, expect: { pid: rec.pid } },
        ]);
        if (tunnel) emit({ id, status: "stopped", attempts: 0 }); // F010: report stopped after cleanup
      }
    }
  }
}
