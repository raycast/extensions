import { execFileSync } from "child_process";
import type { PortMapping, TunnelConfig } from "../types";
import type { PidRecord } from "./pid-registry";

/**
 * SSH process identity + pidfile-entry disposition — pure decisions (no fs,
 * no LocalStorage) so the adopt/spawn/clear semantics are unit-testable.
 * src/ssh.ts wires these to the live process table.
 */

export function getProcessCmd(pid: number): string | null {
  try {
    return execFileSync("ps", ["-p", String(pid), "-o", "command="], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

/** Bound on one lsof lookup (same 2s bound the setup checkLocalPort uses). */
export const LSOF_TIMEOUT_MS = 2_000;

/**
 * Pids LISTENING on a local TCP port — one lsof invocation, deduped.
 * lsof exit-1 (nobody listens) and lsof missing/failure both yield []: the
 * caller treats "no pid" as "could not locate a holder", never as proof the
 * port is free. (I/O helper alongside getProcessCmd — the pure decisions
 * stay below.)
 */
export function lsofListenPids(port: number): number[] {
  try {
    const out = execFileSync("lsof", ["-tiTCP:" + port, "-sTCP:LISTEN"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: LSOF_TIMEOUT_MS,
    });
    return [
      ...new Set(
        out
          .trim()
          .split("\n")
          .map((l) => parseInt(l, 10))
          .filter((n) => Number.isInteger(n) && n > 0),
      ),
    ];
  } catch {
    return [];
  }
}

/** Build one forward arg per mapping (multiple mappings run in the same ssh). */
export function buildForwardArgs(ports: PortMapping[]): string[] {
  return ports.map((p) =>
    p.direction === "L"
      ? `-L ${p.local}:localhost:${p.remote}`
      : `-R ${p.remote}:localhost:${p.local}`,
  );
}

/**
 * Forward specs (`-L` / `-R` + spec token) in one cmdline — the multiset the
 * candidate process is actually forwarding. ps renders our spawn argv as
 * `… <host> -L 8080:localhost:80 -R 9001:localhost:9000`, so each direction
 * flag is a whole token immediately followed by its spec. A flag with no
 * following spec counts as a bare `-L`/`-R` spec — it can never equal a
 * configured `direction:spec` entry, so a torn cmdline simply mismatches.
 */
export function cmdlineForwardSpecs(cmdline: string): string[] {
  const tokens = cmdline.split(/\s+/);
  const specs: string[] = [];
  for (const [i, t] of tokens.entries()) {
    if (t === "-L" || t === "-R") specs.push(`${t}:${tokens[i + 1] ?? ""}`);
  }
  return specs;
}

/** Sorted multiset copy — order of `-L`/`-R` args is not identity. */
function sortedSpecs(specs: string[]): string[] {
  return [...specs].sort();
}

/**
 * Is this pidfile entry still backed by a real, matching ssh process?
 * F001: so khớp SUB-TOKEN cho port args — portArg "-L 8081:localhost:8081" là 1 argv chứa
 * space, ps nối argv bằng space → không token nào bằng nguyên cả arg; phải tách từng sub-token.
 * F011: host so khớp TOKEN-LEVEL (validate chặn space nên an toàn; chặn false positive
 * 'u@ex.com' trong 'u@ex.com.au'); keyPath giữ SUBSTRING (path có thể chứa space — split sẽ vỡ).
 *
 * Greptile fix: the port match is now EXACT SET EQUALITY (as a multiset),
 * not `every-configured ⊆ cmdline`. The old subset rule adopted an ssh
 * carrying our full spec PLUS extra forwards — a process bound to ports
 * this tunnel never configured. `cmdlineForwardSpecs` re-derives the
 * candidate's `-L`/`-R` set at token level (same F001 sub-token semantics:
 * direction flag + spec token), so EXTRA forwarding specs reject the
 * match — extras → not ours.
 */
export function isOurs(tunnel: TunnelConfig, cmdline: string | null): boolean {
  if (!cmdline) return false;
  const cmdTokens = cmdline.split(/\s+/);
  const configured = sortedSpecs(
    tunnel.ports.map((p) =>
      p.direction === "L"
        ? `-L:${p.local}:localhost:${p.remote}`
        : `-R:${p.remote}:localhost:${p.local}`,
    ),
  );
  const candidate = sortedSpecs(cmdlineForwardSpecs(cmdline));
  return (
    cmdline.includes("ssh") && // binary path (/usr/bin/ssh) — substring
    keyPathInCmdline(tunnel.keyPath, cmdline) && // keyPath có thể có space — substring an toàn
    cmdTokens.includes(tunnel.host) && // host không có space (đã validate) — token exact
    configured.length > 0 &&
    configured.length === candidate.length &&
    configured.every((s, i) => s === candidate[i])
  );
}

/**
 * Kill/adopt predicate substrate — SINGLE OWNER of the keyPath↔cmdline rule.
 * A stored keyPath only identifies our spawn when it is NON-EMPTY:
 * `cmdline.includes("")` is true for EVERY cmdline → an empty/garbage keyPath
 * would kill or adopt a foreign pid blind.
 */
export function keyPathInCmdline(
  keyPath: string | undefined,
  cmdline: string | null,
): boolean {
  return !!keyPath && !!cmdline && cmdline.includes(keyPath);
}

/* ------------------------------------------------------------------ */
/* Spawn-claim disposition (Greptile fix — atomic "no entry → spawn").   */
/*                                                                      */
/* A claim record (`claim: true`, pid = the CLAIMING extension process,  */
/* startedAt = claim timestamp) is written atomically inside the         */
/* registry lockfile by claimRegistry. Every reader that decides        */
/* "may I spawn" must honor it BEFORE treating the pid as an ssh: the    */
/* pid is a node/Raycast process, not a forwarder — isOurs would see a   */
/* foreign cmdline → `clear`, and clearing a live+fresh claim re-opens   */
/* the very check→spawn race the claim exists to close.                  */
/* ------------------------------------------------------------------ */

/** A claim older than this is orphaned (its holder died mid-spawn or wedged). */
export const CLAIM_FRESH_MS = 60_000;

export type ClaimDisposition =
  /** live claimer + fresh claim → another process is mid-spawn for this id; suppress. */
  | { action: "suppress" }
  /** dead claimer or claim older than CLAIM_FRESH_MS (or unparsable timestamp) → orphaned; the claim may be overwritten/cleared. */
  | { action: "clearable" };

/**
 * Verdict for ONE claim record seen by a would-be spawner.
 * `claimerAlive` = signal-0 on `rec.pid` (the claiming PROCESS's pid).
 * A live claimer suppresses only while the claim is fresh — a live process
 * holding a stale claim means its spawn path wedged or the post-spawn `set`
 * was lost; reclaiming beats wedging the tunnel for the process lifetime.
 */
export function claimDisposition(
  rec: PidRecord,
  claimerAlive: boolean,
  now: number,
): ClaimDisposition {
  const claimedAt = Date.parse(rec.startedAt);
  const fresh = Number.isFinite(claimedAt) && now - claimedAt < CLAIM_FRESH_MS;
  return claimerAlive && fresh
    ? { action: "suppress" }
    : { action: "clearable" };
}

/**
 * THE claim-protection gate — the single check every claim consumer shares
 * so semantics cannot diverge (rul_256f83b1: a live+fresh FOREIGN claim
 * record is never deleted/overwritten by a process that does not own it;
 * stopTunnel and startManager loop-2 used to be claim-blind deleteIf
 * sites).
 *
 * `rec` must be the record under evaluation; `selfPid` is the evaluating
 * process's pid and `claimerAlive` the signal-0 result on `rec.pid`.
 * False for: non-claim records (no flag), our own claims (selfPid match —
 * reclaimable/deletable), and dead/stale claims (claimDisposition
 * clearable — orphaned protection ends with its holder).
 */
export function foreignClaimProtected(
  rec: PidRecord,
  selfPid: number,
  claimerAlive: boolean,
  now: number,
): boolean {
  return (
    rec.claim === true &&
    rec.pid !== selfPid &&
    claimDisposition(rec, claimerAlive, now).action === "suppress"
  );
}

/* ------------------------------------------------------------------ */
/* Kill identity — every site that sends a signal to a registry pid      */
/* funnels through `killPidMatches` (bugfix-wave-1 #5). No stray         */
/* `.includes(` kill checks may exist in src/ssh.ts.                     */
/*                                                                     */
/* What proves "we spawned this pid": only the PidRecord — it is the    */
/* spawn-time snapshot. Current config is NOT kill identity: the user   */
/* may have edited keyPath/ports/host after the spawn, and the live pid */
/* still runs the OLD args. Recorded today: pid + keyPath only.         */
/*                                                                     */
/* So the predicate is argv0==ssh (binary term — a non-ssh process      */
/* merely carrying the keyPath string, e.g. `rsync -e "ssh -i key"`,    */
/* must never be killed) + `-i <recKeyPath>` token pair + spawn-marker  */
/* tokens every tunnel spawn always carries (BatchMode/ExitOnForward-   */
/* Failure). Port/host sub-tokens are deliberately NOT kill inputs:     */
/* they are not in PidRecord (pid-registry.ts is out of this unit's     */
/* write scope — recorded ports would be needed to close the shared-    */
/* key + pid-reuse edge where a sibling tunnel's ssh reuses a stale     */
/* entry's pid), and deriving them from CURRENT config would re-break   */
/* #5 (edited ports → kill suppressed → orphan holds the port).          */
/* ------------------------------------------------------------------ */

/**
 * Spawn-fingerprint tokens present in EVERY tunnel ssh we spawn (fixed
 * protocol flags). Frozen here independent of SSH_BASE_ARGS wiring.
 */
export const SPAWN_MARKER_TOKENS: readonly string[] = [
  "BatchMode=yes",
  "ExitOnForwardFailure=yes",
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Does `cmdline` look like a pid WE spawned under `recKeyPath`?
 * Requires ALL of:
 *  - argv0 resolves to an `ssh` binary (token "ssh" or ".../ssh") — rules out
 *    foreign processes that merely embed the keyPath/`ssh` string in argv;
 *  - `-i <recKeyPath>` as a token pair (`-i` a whole token, keyPath matching at
 *    its end — `/keys/k1` must not match `-i /keys/k1.bak`);
 *  - every SPAWN_MARKER_TOKENS token present (fixed spawn fingerprint — rules
 *    out interactive/other-tool ssh invocations sharing the key).
 * A null cmdline or empty keyPath never kills. Never call with current-config
 * keyPath: the live pid runs the SPAWN-TIME args.
 */
export function killPidMatches(
  cmdline: string | null,
  recKeyPath: string | undefined,
): boolean {
  if (!cmdline || !recKeyPath) return false;
  const argv0 = cmdline.split(/\s+/, 1)[0] ?? "";
  if (!(argv0 === "ssh" || argv0.endsWith("/ssh"))) return false;
  const keyPair = new RegExp(
    `(?:^|\\s)-i ${escapeRegExp(recKeyPath)}(?:\\s|$)`,
  );
  if (!keyPair.test(cmdline)) return false;
  const tokens = cmdline.split(/\s+/);
  return SPAWN_MARKER_TOKENS.every((t) => tokens.includes(t));
}

/* ------------------------------------------------------------------ */
/* Kill escalation state machine (bugfix-wave-1 #14).                     */
/* killTree used to fire SIGKILL via setTimeout().unref() — if our      */
/* process exited inside the 2s window the escalation died with it and  */
/* a SIGTERM-resistant ssh survived UNTRACKED (entry already deleted).  */
/* Now every site verifies death before deleting the registry entry:    */
/* `nextKillStep` is the pure driver — the caller signals a pid, blocks */
/* briefly, re-checks liveness, and only treats the pid as dead when    */
/* signal(0) fails. A pid still alive after SIGKILL keeps its entry     */
/* (the invariant: a live ssh always has a registry entry or an         */
/* in-memory handle).                                                    */
/* ------------------------------------------------------------------ */

export type KillStep =
  | { kind: "signal"; signal: "SIGTERM" | "SIGKILL"; waitMs: number }
  | { kind: "done"; dead: boolean };

export const KILL_TERM_GRACE_MS = 2_000;
export const KILL_KILL_GRACE_MS = 500;

/**
 * Drive the escalate-until-dead sequence without timers:
 *   (not dead) → SIGTERM → wait ≤2s → alive? → SIGKILL → wait ≤0.5s → verdict.
 * `alive` is the post-signal liveness re-check (signal-0).
 */
export function nextKillStep(alive: boolean, sent?: string): KillStep {
  if (!alive) return { kind: "done", dead: true };
  if (sent === undefined)
    return { kind: "signal", signal: "SIGTERM", waitMs: KILL_TERM_GRACE_MS };
  if (sent === "SIGTERM")
    return { kind: "signal", signal: "SIGKILL", waitMs: KILL_KILL_GRACE_MS };
  return { kind: "done", dead: false }; // survived SIGKILL — caller keeps the entry
}

/* ------------------------------------------------------------------ */

export type EntryDisposition =
  /** pid alive AND verifiably this tunnel's ssh → adopt; suppress spawn. */
  | { action: "adopt" }
  /**
   * pid alive but identity UNVERIFIABLE (ps failed → cmdline null) → keep the
   * entry, kill nothing, spawn nothing this cycle. Clearing would orphan a
   * possibly-live ssh; spawning would duplicate-bind (EADDRINUSE) and burn
   * reconnect attempts while the real ssh still holds the port.
   */
  | { action: "keep" }
  /**
   * pid dead or foreign → clear the entry, spawn fresh.
   * `killPid` is set when the pid is still alive AND matches the SPAWN-TIME
   * identity recorded in `rec` (old process of ours, config edited) → kill
   * before clearing so it can't orphan while holding the port.
   * A live pid failing `killPidMatches` (OS pid reuse by a foreign process,
   * or anything not verifiably our spawn) is cleared without killing —
   * never kill on weak identity.
   */
  | { action: "clear"; killPid?: number }
  /** no on-disk entry → spawn fresh. */
  | { action: "none" };

/**
 * Single-read entry evaluation (#10 fix core). The caller reads the registry
 * ONCE into a local, runs `isAlive`/`getProcessCmd` once, and passes the
 * results in — there is no double-read window where the entry can be deleted
 * between two sync reads (the old `readPidRegistry()[id].pid` TypeError).
 *
 * This also fixes foreign-pid suppression: the old check suppressed spawn for
 * ANY alive pidfile pid. Now a live pid only suppresses spawn when it is
 * verifiably THIS tunnel's ssh (`adopt`); a live foreign pid yields `clear`. Adopt additionally requires `tunnel.enabled` — a disabled
 * tunnel's leftover ssh is cleared+killed (F010), never adopted.
 *
 * #5: kill identity is `rec.keyPath` (what the live pid was actually spawned
 * with), never `tunnel.keyPath` — a keyPath edit must still let us kill the
 * old spawn before it orphans holding the port.
 */
export function entryDisposition(
  tunnel: TunnelConfig,
  rec: PidRecord | undefined,
  alive: boolean,
  cmdline: string | null,
): EntryDisposition {
  if (!rec) return { action: "none" };
  if (!alive) return { action: "clear" }; // dead pid → safe to clear
  if (cmdline === null) return { action: "keep" }; // alive but unverifiable
  if (tunnel.enabled && isOurs(tunnel, cmdline)) return { action: "adopt" };
  const killPid = killPidMatches(cmdline, rec.keyPath) ? rec.pid : undefined;
  return { action: "clear", killPid };
}

/* ------------------------------------------------------------------ */
/* stopTunnel entry plan (bugfix-wave-1 #2).                              */
/* stopTunnel used to kill only via the pidfile rec: if the entry had   */
/* been clobbered (no rec / mismatched pid) it killed nothing while     */
/* `processes.get(id)` still held OUR spawned ssh → it forwarded        */
/* forever, invisible to every cleanup path. The in-memory handle is    */
/* first-class kill authority: we spawned it, its pid IS the identity — */
/* no `ps` verification needed. That also upgrades `keep` (alive pid +  */
/* ps failed): a tracked child whose pid equals rec.pid needs no ps     */
/* proof to be killed.                                                  */
/* ------------------------------------------------------------------ */

export type StopEntryDisposition =
  | { action: "none" } // no entry — nothing to kill/delete via registry
  | { action: "keep" } // alive + unverifiable + no handle proof — entry stays, nothing killed
  | { action: "delete" } // dead pid or VERIFIED-FOREIGN live pid — stale/foreign entry is safe to drop, NO signal
  | { action: "kill-then-delete"; pid: number }; // ours (handle or predicate proof) — signal, then conditional delete once dead: CONFIRMED for a foreign pid (signal-0), ASSURED for a handle-owned pid (uncatchable SIGKILL — signal-0 can't see own-child death inside a blocked loop anyway)

/**
 * Decide what a user-initiated stop does to ONE registry entry.
 * `trackedPid` = pid of our in-memory spawned child for this id (if any).
 * Handle identity beats `ps`: trackedPid === rec.pid kills even when
 * cmdline is null (keep-path upgrade) or the cmdline predicate is torn —
 * the handle IS proof we spawned that pid.
 * A live pid failing `killPidMatches` is foreign (OS pid reuse): the entry
 * is deleted WITHOUT a signal — never kill a foreign pid.
 */
export function stopEntryDisposition(
  trackedPid: number | undefined,
  rec: PidRecord | undefined,
  alive: boolean,
  cmdline: string | null,
): StopEntryDisposition {
  if (!rec) return { action: "none" };
  if (trackedPid !== undefined && trackedPid === rec.pid) {
    return { action: "kill-then-delete", pid: rec.pid };
  }
  if (!alive) return { action: "delete" }; // dead pid — stale entry, nothing to signal
  if (cmdline === null) return { action: "keep" }; // alive, unverifiable, no handle proof
  if (killPidMatches(cmdline, rec.keyPath)) {
    return { action: "kill-then-delete", pid: rec.pid };
  }
  return { action: "delete" }; // verified foreign — drop the stale entry, never signal it
}

/* ------------------------------------------------------------------ */
/* Registry hygiene under corrupt placeholders (routed Unit E item).      */
/*                                                                      */
/* #12 keeps every pidfile entry under a corrupt placeholder UNTOUCHED   */
/* — a live pid could back a still-forwarding ssh whose only crime is a   */
/* dropped-out config, so it is never signalled and never deleted. But a  */
/* DEAD pid carries no orphan risk at all: keeping its entry forever is   */
/* pure registry rot. The honest rule: dead → delete the stale entry      */
/* (conditional deleteIf on the exact pid inspected); alive → keep,       */
/* never signal.                                                        */
/* ------------------------------------------------------------------ */

export type CorruptEntryAction =
  /** dead pid under a corrupt placeholder — entry is stale-only, safe to drop. */
  | { action: "delete-stale" }
  /** live pid — never touch: the entry may track a still-forwarding ssh. */
  | { action: "keep" };

export function corruptEntryAction(alive: boolean): CorruptEntryAction {
  return alive ? { action: "keep" } : { action: "delete-stale" };
}

/* ------------------------------------------------------------------ */
/* Bind-conflict resolution (bugfix-wave-1 #16).                          */
/*                                                                      */
/* When our ssh exits after failing to bind a -L port (Address already   */
/* in use → non-zero exit under ExitOnForwardFailure), the honest next   */
/* step is to find WHO holds the port:                                   */
/*  - verifiably an ssh we spawned with THIS tunnel's exact config       */
/*    (untracked orphan / leftover duplicate) → kill + the retry loop    */
/*    binds cleanly;                                                     */
/*  - anything else → report the pid/process honestly, NEVER signal it   */
/*    — holding our wanted port is not a killable offence for a foreign  */
/*    process, and an unverifiable holder is not ours by definition.     */
/*                                                                      */
/* Identity strength: `ours` requires BOTH killPidMatches (argv0==ssh +   */
/* `-i <keyPath>` token pair + fixed spawn-marker tokens — the Unit-B     */
/* kill predicate, against the CURRENT config keyPath because a holder   */
/* matching THIS tunnel's full config must have been spawned from it)    */
/* AND isOurs (host token + every port sub-token — so a sibling tunnel   */
/* sharing the key but forwarding different ports/host can never be      */
/* killed: it reads as foreign). This conjunction is at least as strong  */
/* as the predicate Unit B applies to registry kills — plus the config   */
/* terms that make "same tunnel" meaningful for a holder with no         */
/* PidRecord to identify it by.                                          */
/* ------------------------------------------------------------------ */

export type BindConflictEvidence =
  /** a LOCAL listener failed FATALLY on our own machine (an -L bind —
   * every getaddrinfo result refused, or the aggregate failure printed).
   * `port` is recoverable from most fatal lines; absent → probe every -L
   * mapping's local port in the caller. */
  | { kind: "local-bind"; port?: number }
  /** sshd refused the -R bind of port N on the SERVER side — lsof on this
   * machine is meaningless for it; report-only. */
  | { kind: "remote-bind"; port: number }
  /** Reserved for a generic EADDRINUSE-class fatal failure carrying no port
   * context — describeBindConflict's exhaustive switch consumes it. NO
   * current pattern emits it: a bare `Address already in use` line is
   * stale output (see below), not evidence. */
  | { kind: "address-in-use" }
  /** no bind-conflict evidence in the captured stderr tail. */
  | { kind: "none" };

/**
 * Classify the last chunk of a dead ssh's stderr for EADDRINUSE-class
 * evidence. Reads a bounded tail (the caller passes at most the last few
 * KB — see readStderrTail): ssh writes bind errors just before exiting.
 *
 * PROVENANCE — these patterns encode the documented OpenSSH stderr shapes
 * (channels.c local-listener path / clientloop.c remote-forward reply).
 *
 * FATAL-MARKER GATE (why per-address lines are never evidence):
 * `channel_setup_fwd_listener_tcpip` iterates `getaddrinfo()` results — a
 * per-address `bind [x]:y: errno` failure prints and CONTINUES to the next
 * address; it is fatal only when ALL addresses fail (`cannot listen to
 * port` + `Could not request local forwarding.`). Default `localhost`
 * resolves to `::1` + `127.0.0.1`, so a partially-occupied port logs a
 * NON-FATAL `bind [127.0.0.1]:8080: Address already in use` while ssh binds
 * `::1` and keeps running — that stale line sits in the stderr file for
 * the whole session, and classifying a later unrelated exit from it would
 * misdiagnose AND could hunt/kill a holder on the wrong evidence. So
 * `bind [addr]:port:` lines and bare `bind:`/`Address already in use`
 * lines are never standalone evidence → `none`.
 *
 * Evidence = fatal markers only:
 *  - `channel_setup_fwd_listener_tcpip: cannot listen to port: N` —
 *    CLIENT-side local-listener failure → local-bind (checked first so a
 *    mixed tail resolves to the actionable, lsof-resolvable kind).
 *  - `Warning: remote port forwarding failed for listen port N` — sshd
 *    refused the -R bind (fatal under ExitOnForwardFailure) → remote-bind.
 *  - `bind: cannot listen to port: N` — older aggregate fatal shape →
 *    local-bind (kept; harmless, still local).
 *  - `Could not request local forwarding.` — aggregate fatal marker with
 *    NO port in the line → local-bind{port:undefined} (all-`-L`-ports
 *    probe in the caller). No hint extraction: in OpenSSH a failing
 *    listener's own per-address `bind [x]:y:` lines are ALWAYS followed by
 *    `cannot listen to port`, so `Could not request` alone means the
 *    listener died pre-bind and every `bind [x]` line in the tail is
 *    necessarily STALE (an earlier partial bind) — stale-only machinery
 *    would only set the wrong port.
 *
 * Empirical capture of the real stderr on the target OS is a manual-test
 * checklist item — an sshd probe cannot run on this workspace.
 */
export function bindConflictEvidence(stderrTail: string): BindConflictEvidence {
  const portOf = (re: RegExp): number | undefined => {
    const m = re.exec(stderrTail);
    return m ? parseInt(m[1], 10) : undefined;
  };
  // self-bounding fatal: client-side local-listener failure (carries port)
  const localPort = portOf(
    /channel_setup_fwd_listener_tcpip: cannot listen to port: (\d+)/i,
  );
  if (localPort !== undefined) return { kind: "local-bind", port: localPort };
  // self-bounding fatal: sshd refused the -R bind (port is server-side)
  const remotePort = portOf(
    /Warning: remote port forwarding failed for listen port (\d+)/i,
  );
  if (remotePort !== undefined)
    return { kind: "remote-bind", port: remotePort };
  // older aggregate fatal shape
  const bindPort = portOf(/bind: cannot listen to port: (\d+)/i);
  if (bindPort !== undefined) return { kind: "local-bind", port: bindPort };
  // aggregate fatal marker, no port in the line — and no hint recovery:
  // a `bind [x]` line co-present without `cannot listen` is provably stale
  // (see header — the failing listener died pre-bind).
  if (/could not request local forwarding/i.test(stderrTail)) {
    return { kind: "local-bind" };
  }
  return { kind: "none" };
}

export type PortHolderDisposition =
  /** verifiably OUR ssh spawned from THIS tunnel's config — killable. */
  | { kind: "ours"; pid: number }
  /** a real pid whose cmdline is NOT verifiably ours — report, never signal. */
  | { kind: "foreign"; pid: number; desc: string }
  /** pid found but `ps` failed — identity unverifiable → not ours, never signal. */
  | { kind: "unverifiable"; pid: number };

/**
 * Who may be killed for holding the port. `desc` is a human summary (argv0
 * + truncated cmdline) for the foreign-report path — a pid is ONLY
 * signalled through `ours`.
 */
export function portHolderDisposition(
  tunnel: TunnelConfig,
  pid: number,
  cmdline: string | null,
): PortHolderDisposition {
  if (cmdline === null) return { kind: "unverifiable", pid };
  // Same-strength-as-Unit-B identity for the kill branch: spawn fingerprint
  // (killPidMatches) AND full-config match (isOurs). Both are required —
  // killPidMatches alone would kill a sibling tunnel sharing the keyPath;
  // isOurs alone lacks the argv0==ssh + `-i` token-pair guard terms.
  if (killPidMatches(cmdline, tunnel.keyPath) && isOurs(tunnel, cmdline)) {
    return { kind: "ours", pid };
  }
  const argv0 = cmdline.split(/\s+/, 1)[0] ?? "?";
  const cmd = cmdline.length > 80 ? cmdline.slice(0, 77) + "..." : cmdline;
  return { kind: "foreign", pid, desc: `${argv0} (${cmd})` };
}
