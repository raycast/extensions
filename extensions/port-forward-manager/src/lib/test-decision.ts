/**
 * Test Connection decisions — pure (no fs, child_process, LocalStorage,
 * timers, or Math.random inside the tested functions) so the
 * test-connection hardening fixes (bugfix-wave-1 #13 / #13-stall / #18) are
 * unit-testable. src/setup.tsx wires these to the live ssh child, lsof, and
 * Raycast toasts.
 *
 * ────────────────────────────────────────────────────────────────────
 * WHAT "CONNECTION OK" MEANS (#13-stall — the honesty contract)
 * ────────────────────────────────────────────────────────────────────
 * The old test reported green when the ssh process merely SURVIVED a 12s
 * window plus a TCP connect to the -L bind. Both are weak evidence:
 *  - a host that accepts TCP then stalls pre-auth leaves ssh alive for the
 *    whole window (ConnectTimeout only bounds the TCP-connect phase — ssh
 *    flags are byte-invariant, so no banner/auth timeout may be added);
 *  - a TCP accept on the local port only proves a LISTENER exists.
 *
 * The honest proof is an AUTH ROUND-TRIP INSIDE THE FORWARDED SESSION:
 * the test ssh runs a remote command (`REMOTE_PROOF_CMD`) and must exit 0.
 * Exit-0 proves, in one shot:
 *   auth completed   — sshd ran the remote command (it only runs post-auth);
 *   -L binds bound   — ExitOnForwardFailure=yes makes any failed LOCAL bind
 *                      fatal before the session opens;
 *   -R binds bound   — ExitOnForwardFailure also makes a remote-forward
 *                      refusal fatal; the remote command keeps the session
 *                      open ~2s so an async -R refusal has time to land
 *                      BEFORE the proof command finishes (a bare `true`
 *                      could exit-0 while the refusal is still in flight —
 *                      that is why the proof command is `sleep 2`, pinned).
 * Anything short of exit-0 is NOT ok — see `probeVerdict`.
 *
 * Worst-case wall time (constants, stated for the "<~15s" invariant):
 *   lsof port checks (parallel, 2s timeout) ≤2s + probe deadline 13s ≈ 15s.
 * SSH_TEST_DEADLINE_MS = ConnectTimeout(10) + proof sleep(2) + ~1s
 * auth/handshake margin. A legit-but-slower auth that exceeds the deadline
 * is reported as stalled-timeout — literally true ("no proof within 13s"),
 * never green.
 */

/* ------------------------------------------------------------------ */
/* Terminal verdicts                                                    */
/* ------------------------------------------------------------------ */

export type LocalPortStatus = "free" | "ours" | "occupied";

/**
 * Terminal verdicts for one Test Connection run. There is deliberately NO
 * "bound-but-unproven" terminal state: a -L bind is only ever reported OK
 * when the SAME ssh session proved auth + forwards via exit-0, so a bind
 * can never be green while unproven. While the probe is still running the
 * user sees the animated "Testing connection…" toast — the only honest
 * states once it resolves are these six.
 */
export type TestVerdict =
  /** exit-0 on the proof session: auth round-trip completed AND every
   * requested forward bound inside that session. The only green claim. */
  | { kind: "ok" }
  /** sshd rejected us (permission denied / bad key). */
  | { kind: "auth-failed"; reason?: string }
  /** everything else that ended the probe without proof: TCP failure, spawn
   * error, killed mid-probe, bind failure racing the lsof pre-check, -R
   * refusal, non-zero exit. */
  | { kind: "connect-failed"; reason?: string }
  /** deadline hit with the ssh child still alive — accepted TCP (or not)
   * but no auth round-trip within the window. Never green. */
  | { kind: "stalled-timeout"; reason?: string }
  /** pre-spawn lsof check: a verifiably-ours ssh already listens on the
   * requested -L port — the tunnel config is proven by the live process. */
  | { kind: "already-running"; port: number }
  /** pre-spawn lsof check: a foreign process holds the -L port. */
  | { kind: "port-busy"; port: number };

/* ------------------------------------------------------------------ */
/* Probe argv                                                           */
/* ------------------------------------------------------------------ */

/**
 * The remote command that turns "ssh stayed alive" into "ssh proved a
 * session". Pinned to `sleep 2` (see module header): it keeps the
 * authenticated session open ~2s so async remote-forward (-R) refusals can
 * propagate and go fatal under ExitOnForwardFailure BEFORE the command
 * ends. Shortening to `true` re-opens the race where a refused -R still
 * reports green — the tests pin this value.
 */
export const REMOTE_PROOF_CMD = "sleep 2";

/**
 * Probe deadline. Must exceed ConnectTimeout(10s) + REMOTE_PROOF_CMD(2s) so
 * a fully-legit slow path can still prove itself; bounded so the whole test
 * stays < ~15s. Changing this below 12s re-breaks legit-slow hosts; the
 * tests pin the boundary.
 */
export const SSH_TEST_DEADLINE_MS = 13_000;

/**
 * Build the test-ssh argv — SINGLE OWNER of the one deliberate deviation
 * from the tunnel spawn: "-N" is dropped. `-N` forbids remote commands, and
 * the remote command IS the auth proof (#13-stall) — without it the session
 * can only ever prove "alive", never "authenticated". Every other flag
 * (BatchMode, StrictHostKeyChecking=accept-new, ConnectTimeout=10,
 * ServerAlive*, ExitOnForwardFailure=yes, -T) passes through verbatim —
 * SSH_BASE_ARGS stays byte-identical; the omission happens at this call
 * site, not in the constant. The proof command is appended LAST (ssh joins
 * trailing args into the remote command string).
 */
export function sshTestArgs(input: {
  keyPath: string;
  host: string;
  baseArgs: readonly string[];
  forwardArgs: readonly string[];
}): string[] {
  return [
    "-i",
    input.keyPath,
    ...input.baseArgs.filter((a) => a !== "-N"),
    input.host,
    ...input.forwardArgs,
    REMOTE_PROOF_CMD,
  ];
}

/* ------------------------------------------------------------------ */
/* Probe race → verdict (the #13-stall core)                            */
/* ------------------------------------------------------------------ */

export type ProbeResult =
  /** the child ended inside the deadline: normal exit (code may be null on
   * signal), or a spawn 'error' event (ENOENT/EACCES — 'exit' may never
   * fire, so it rides the same channel). */
  | {
      kind: "ended";
      code: number | null;
      signal: NodeJS.Signals | null;
      spawnError: string | null;
    }
  /** SSH_TEST_DEADLINE_MS elapsed with the child still alive. */
  | { kind: "deadline" };

/** stderr patterns that mean sshd refused authentication. */
const AUTH_FAIL = /permission denied|authentication failed|invalid format/i;

/**
 * Map the race outcome to a terminal verdict.
 *
 * THE honesty rule: `ok` is reachable ONLY through `{kind:"ended",
 * code:0}`. A deadline (child alive, no proof) is stalled-timeout — never
 * success. A signal end means the probe was killed (user save/unmount, or
 * our own post-deadline kill racing the exit event) → connect-failed with
 * the signal as the reason, never success.
 *
 * `code === 0` is checked before the stderr patterns: a proved session is
 * proved even if ssh emitted warnings (e.g. a benign stderr line matching
 * AUTH_FAIL is not expected, but exit-0 is authoritative anyway).
 */
export function probeVerdict(result: ProbeResult, stderr: string): TestVerdict {
  if (result.kind === "deadline") {
    return {
      kind: "stalled-timeout",
      reason: `no auth round-trip within ${SSH_TEST_DEADLINE_MS / 1_000}s`,
    };
  }
  const reason = stderrReason(stderr);
  if (result.spawnError !== null) {
    return {
      kind: "connect-failed",
      reason: `spawn error: ${result.spawnError}`,
    };
  }
  if (result.code === 0) {
    return { kind: "ok" };
  }
  if (result.signal !== null) {
    return {
      kind: "connect-failed",
      reason: `killed (signal ${result.signal})`,
    };
  }
  if (AUTH_FAIL.test(stderr)) {
    return { kind: "auth-failed", reason };
  }
  const exitDesc =
    result.code === null ? "no exit status" : `exit ${result.code}`;
  return { kind: "connect-failed", reason: reason ?? exitDesc };
}

/* ------------------------------------------------------------------ */
/* Pre-spawn local-port gate                                            */
/* ------------------------------------------------------------------ */

/**
 * First non-free -L binding wins, in row order — preserves the old
 * sequential early-return semantics while the caller resolves the lsof
 * probes in parallel (2s bound each, Promise.all → ≤2s total instead of
 * n×2s). Returns null when every -L port is free (caller may spawn).
 */
export function localPortGate(
  bindings: ReadonlyArray<{ local: number; status: LocalPortStatus }>,
): TestVerdict | null {
  for (const b of bindings) {
    if (b.status === "ours") return { kind: "already-running", port: b.local };
    if (b.status === "occupied") return { kind: "port-busy", port: b.local };
  }
  return null;
}

/**
 * Who holds a -L port, per lsof+identity check (checkLocalPort wiring).
 *
 * The routed dying-probe case: `testChildren` still contains a LIVE test
 * ssh (previous run inside its TERM→KILL window, or any tracked probe) —
 * its cmdline genuinely matches `isOurs`, so an unfiltered check would
 * claim "already-running" green for what is only a probe that must die.
 * A live test child is therefore treated as FREE: a dying one releases
 * the port, OR the spawn fails honestly under ExitOnForwardFailure
 * (connect-failed — never a false green). A live concurrent probe's port
 * is caught the same way by the proof session's ExitOnForwardFailure.
 */
export function portHolderStatus(
  holderIsLiveTestChild: boolean,
  holderMatchesTunnel: boolean,
): LocalPortStatus {
  if (holderIsLiveTestChild) return "free";
  return holderMatchesTunnel ? "ours" : "occupied";
}

/* ------------------------------------------------------------------ */
/* Display                                                              */
/* ------------------------------------------------------------------ */

/** Last ≤2 non-empty stderr lines — same reason surface as the old toast. */
export function stderrReason(stderr: string): string | undefined {
  const reason = stderr
    .trim()
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .slice(-2)
    .join(" ")
    .trim();
  return reason || undefined;
}

/**
 * What the user sees per verdict. `style` is Raycast-agnostic ("success" /
 * "failure" — the caller maps to Toast.Style). Green is only ever attached
 * to `ok` (proven session) and `already-running` (a verifiably-ours ssh is
 * already forwarding the same config); every unproven outcome is red.
 */
export function verdictToast(verdict: TestVerdict): {
  style: "success" | "failure";
  title: string;
  message?: string;
} {
  switch (verdict.kind) {
    case "ok":
      return {
        style: "success",
        title: "SSH OK — auth + forwards verified",
      };
    case "already-running":
      return {
        style: "success",
        title: `Tunnel already running on port ${verdict.port} — OK`,
      };
    case "port-busy":
      return {
        style: "failure",
        title: `Port ${verdict.port} is occupied by another process — cannot forward`,
      };
    case "auth-failed":
      return {
        style: "failure",
        title: "SSH authentication failed",
        message: verdict.reason,
      };
    case "connect-failed":
      return {
        style: "failure",
        title: "SSH connect failed",
        message: verdict.reason,
      };
    case "stalled-timeout":
      return {
        style: "failure",
        title: "SSH stalled — could not prove a session",
        message:
          verdict.reason ??
          "The host never completed the auth round-trip — treat as unreachable or very slow",
      };
  }
}
