import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bindConflictEvidence,
  buildForwardArgs,
  corruptEntryAction,
  entryDisposition,
  isOurs,
  killPidMatches,
  nextKillStep,
  portHolderDisposition,
  stopEntryDisposition,
} from "./ssh-identity";
import type { TunnelConfig } from "../types";
import type { PidRecord } from "./pid-registry";

function tunnel(over: Partial<TunnelConfig> = {}): TunnelConfig {
  return {
    id: "t1",
    name: "one",
    host: "u@host.example",
    ports: [{ local: 8080, remote: 80, direction: "L" }],
    keyPath: "/keys/k1",
    enabled: true,
    attempts: 0,
    ...over,
  };
}

function rec(pid: number, keyPath = "/keys/k1"): PidRecord {
  return { pid, startedAt: "2026-11-29T00:00:00.000Z", keyPath };
}

// Full spawn argv as `ps -o command=` renders it — the kill predicate requires
// the fixed spawn-marker tokens (BatchMode=yes + ExitOnForwardFailure=yes), so
// kill-path fixtures must carry the real SSH_BASE_ARGS tail.
const SPAWN_FLAGS =
  "-N -T -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes";
const OUR_CMD = `ssh -i /keys/k1 ${SPAWN_FLAGS} u@host.example -L 8080:localhost:80`;
const FOREIGN_CMD = "ssh -i /keys/other u@host.example -L 9999:localhost:99";

// --- #10: entryDisposition — single-read adopt/clear semantics ---

test("missing entry → none (spawn fresh)", () => {
  const d = entryDisposition(tunnel(), undefined, false, null);
  assert.equal(d.action, "none");
});

test("alive + verifiably our ssh → adopt (spawn suppressed)", () => {
  const d = entryDisposition(tunnel(), rec(4242), true, OUR_CMD);
  assert.equal(d.action, "adopt");
});

test("dead pid → clear, no kill", () => {
  const d = entryDisposition(tunnel(), rec(4242), false, null);
  assert.equal(d.action, "clear");
  assert.equal(d.action === "clear" ? d.killPid : 1, undefined);
});

// THE #10 core: a live pidfile pid that is NOT this tunnel's ssh must NOT
// suppress spawn — the old ensureRunning suppressed on `isAlive(pid)` alone.
test("alive + foreign cmdline (OS reused pid) → clear WITHOUT kill, never adopt", () => {
  const d = entryDisposition(tunnel(), rec(4242), true, FOREIGN_CMD);
  assert.equal(d.action, "clear");
  assert.equal("killPid" in d && d.killPid, undefined); // never kill on weak identity
  assert.notEqual(d.action, "adopt");
});

test("alive + our keyPath but ports changed (edited config) → clear WITH kill", () => {
  // Old process still runs the PRE-edit args: same keyPath, different ports.
  const oldCmd = `ssh -i /keys/k1 ${SPAWN_FLAGS} u@host.example -L 1111:localhost:11`;
  const d = entryDisposition(tunnel(), rec(4242), true, oldCmd);
  assert.equal(d.action, "clear");
  assert.equal(d.action === "clear" ? d.killPid : undefined, 4242);
});

// THE #5 core: kill identity is the RECORDED spawn-time keyPath. User edits
// keyPath while running → the live ssh still has `-i <old key>` — without
// rec.keyPath identity the old code cleared WITHOUT killing → orphan holds
// the port → new spawn EADDRINUSEs.
test("#5: keyPath edited — old ssh still killed via rec.keyPath, never via current config", () => {
  const edited = tunnel({ keyPath: "/keys/k2" }); // current config = NEW key
  const oldSpawnCmd = `ssh -i /keys/k1 ${SPAWN_FLAGS} u@host.example -L 8080:localhost:80`;
  const d = entryDisposition(edited, rec(4242, "/keys/k1"), true, oldSpawnCmd);
  assert.equal(d.action, "clear");
  assert.equal(d.action === "clear" ? d.killPid : undefined, 4242);
});

test("#5: rec.keyPath is authoritative — a foreign ssh carrying the NEW keyPath is never killed", () => {
  // Pidfile pid reused by a FOREIGN ssh that happens to use the EDITED key on a
  // different host. The old code's `keyPathInCmdline(tunnel.keyPath, cmd)`
  // would match /keys/k2 → kill a process we never spawned. With rec.keyPath
  // (=/keys/k1) the `-i` pair doesn't match → clear WITHOUT kill.
  const edited = tunnel({ keyPath: "/keys/k2" });
  const foreignNewKey = `ssh -i /keys/k2 ${SPAWN_FLAGS} other@elsewhere -L 9999:localhost:99`;
  const d = entryDisposition(
    edited,
    rec(4242, "/keys/k1"),
    true,
    foreignNewKey,
  );
  assert.equal(d.action, "clear");
  assert.equal(d.action === "clear" ? d.killPid : 1, undefined); // verified foreign → never killed
});

// P3: alive + ps-failed (cmdline null) is UNVERIFIABLE — keep, never clear.
// Clearing deleted the entry → orphan'd live ssh + duplicate spawn →
// EADDRINUSE → attempts burned to cap-10 while the real ssh still held the port.
test("alive + cmdline null (ps failed) → keep: no kill, no clear, no spawn", () => {
  const d = entryDisposition(tunnel(), rec(4242), true, null);
  assert.equal(d.action, "keep");
});

test("keep is alive-only: dead pid + null cmdline still clears (no orphan possible)", () => {
  const d = entryDisposition(tunnel(), rec(4242), false, null);
  assert.equal(d.action, "clear");
  assert.equal(d.action === "clear" ? d.killPid : 1, undefined);
});

// P3: kill requires a NON-EMPTY keyPath — `"".includes("")` matched every cmdline.
test("empty keyPath never yields a kill decision on a foreign pid", () => {
  const t = tunnel({ keyPath: "" });
  const d = entryDisposition(t, rec(4242), true, FOREIGN_CMD);
  assert.equal(d.action, "clear"); // still cleared (not ours)...
  assert.equal(d.action === "clear" ? d.killPid : 1, undefined); // ...but NOT killed
});

// adopt is enabled-gated: a disabled tunnel's own leftover ssh is clear+kill (F010).
test("disabled tunnel's own ssh → clear WITH kill, never adopt", () => {
  const d = entryDisposition(
    tunnel({ enabled: false }),
    rec(4242),
    true,
    OUR_CMD,
  );
  assert.equal(d.action, "clear");
  assert.equal(d.action === "clear" ? d.killPid : undefined, 4242);
});

test("adopt requires ALL identity parts — keyPath-only match is not enough", () => {
  // same keyPath, different host → not ours → clear (kill: keyPath matches record)
  const cmd = "ssh -i /keys/k1 other@elsewhere -L 8080:localhost:80";
  const d = entryDisposition(tunnel(), rec(1), true, cmd);
  assert.equal(d.action, "clear");
});

// --- isOurs regression anchor (moved module, behaviour preserved) ---

test("isOurs: substring-vs-token boundaries (host token-exact, ports sub-token)", () => {
  const t = tunnel();
  assert.equal(isOurs(t, OUR_CMD), true);
  // host token-level: 'u@host.example' must NOT match 'u@host.example.evil'
  assert.equal(
    isOurs(t, "ssh -i /keys/k1 u@host.example.evil -L 8080:localhost:80"),
    false,
  );
  assert.equal(isOurs(t, null), false);
  // multi-mapping: every port sub-token must be present
  const multi = tunnel({
    ports: [
      { local: 8080, remote: 80, direction: "L" },
      { local: 9000, remote: 9001, direction: "R" },
    ],
  });
  assert.equal(
    isOurs(
      multi,
      "ssh -i /keys/k1 u@host.example -L 8080:localhost:80 -R 9001:localhost:9000",
    ),
    true,
  );
  assert.equal(
    isOurs(multi, "ssh -i /keys/k1 u@host.example -L 8080:localhost:80"),
    false,
  );
});

test("buildForwardArgs: per-direction rendering", () => {
  assert.deepEqual(
    buildForwardArgs([
      { local: 9222, remote: 9222, direction: "L" },
      { local: 3000, remote: 3001, direction: "R" },
    ]),
    ["-L 9222:localhost:9222", "-R 3001:localhost:3000"],
  );
});

// --- #5: killPidMatches — SINGLE OWNER of every kill decision ---

test("killPidMatches: our full spawn argv kills", () => {
  assert.equal(killPidMatches(OUR_CMD, "/keys/k1"), true);
  // absolute-path argv0 also counts as the ssh binary
  assert.equal(killPidMatches(`/usr/bin/${OUR_CMD}`, "/keys/k1"), true);
});

test("killPidMatches: non-ssh argv carrying the keyPath string never kills", () => {
  // rsync invoking ssh as transport — argv0 is rsync, not ssh
  assert.equal(
    killPidMatches(`rsync -e "ssh -i /keys/k1" src/ u@host:dst/`, "/keys/k1"),
    false,
  );
  // a git subprocess line holding the path — no ssh binary at all
  assert.equal(
    killPidMatches("some-tool --identity /keys/k1 --flag", "/keys/k1"),
    false,
  );
  // sshfs is NOT our spawn even though argv0 ends in 'ssh'-ish: must fail argv0
  assert.equal(
    killPidMatches(`sshfs -i /keys/k1 ${SPAWN_FLAGS} u@host: /mnt`, "/keys/k1"),
    false,
  );
});

test("killPidMatches: foreign ssh WITHOUT our spawn fingerprint never kills (pid-reuse guard)", () => {
  // an interactive/other-tool ssh that happens to reuse the pid AND share the
  // key: argv0 ssh + `-i` pair match, but the fixed marker tokens are absent.
  const interactive = "ssh -i /keys/k1 u@host.example";
  assert.equal(killPidMatches(interactive, "/keys/k1"), false);
  // only ONE marker present is still not enough
  const partial = "ssh -i /keys/k1 -o BatchMode=yes u@host.example";
  assert.equal(killPidMatches(partial, "/keys/k1"), false);
});

test("killPidMatches: empty/missing keyPath or null cmdline never kills", () => {
  assert.equal(killPidMatches(OUR_CMD, ""), false);
  assert.equal(killPidMatches(OUR_CMD, undefined), false);
  assert.equal(killPidMatches(null, "/keys/k1"), false);
});

test("killPidMatches: `-i` must be a whole token and the key must END at a token boundary", () => {
  // `--i` / `-X-i` style flags must not count as the -i option
  assert.equal(
    killPidMatches(`ssh --i /keys/k1 ${SPAWN_FLAGS} h`, "/keys/k1"),
    false,
  );
  // /keys/k1 inside a LONGER path (-i /keys/k1.bak) is not our spawn's pair
  assert.equal(
    killPidMatches(`ssh -i /keys/k1.bak ${SPAWN_FLAGS} h`, "/keys/k1"),
    false,
  );
  // keyPath containing spaces still matches (substring semantics for the path)
  assert.equal(
    killPidMatches(
      `ssh -i /my keys/k1 ${SPAWN_FLAGS} u@host -L 1:localhost:2`,
      "/my keys/k1",
    ),
    true,
  );
});

// --- #14: nextKillStep — TERM → verify → KILL → verdict, entry deleted only when dead ---

test("nextKillStep: dead on first check → done, no signal sent", () => {
  assert.deepEqual(nextKillStep(false), { kind: "done", dead: true });
});

test("nextKillStep: alive → SIGTERM; dead after TERM → done; alive → SIGKILL; verdict only after re-check", () => {
  assert.deepEqual(nextKillStep(true), {
    kind: "signal",
    signal: "SIGTERM",
    waitMs: 2_000,
  });
  assert.deepEqual(nextKillStep(false, "SIGTERM"), {
    kind: "done",
    dead: true,
  });
  assert.deepEqual(nextKillStep(true, "SIGTERM"), {
    kind: "signal",
    signal: "SIGKILL",
    waitMs: 500,
  });
  assert.deepEqual(nextKillStep(false, "SIGKILL"), {
    kind: "done",
    dead: true,
  });
  // survived SIGKILL → dead:false — the caller MUST keep the registry entry
  // (a live ssh keeps a tracking handle). The old unref'd-timer shape could
  // never produce this verdict: it deleted first and never verified.
  assert.deepEqual(nextKillStep(true, "SIGKILL"), {
    kind: "done",
    dead: false,
  });
});

// --- #2: stopEntryDisposition — in-memory handle is first-class kill proof ---

test("stopEntryDisposition: no entry → none", () => {
  assert.deepEqual(stopEntryDisposition(1234, undefined, false, null), {
    action: "none",
  });
});

// THE #2 keep-path fix: tracked child pid === rec.pid kills even when `ps`
// failed (cmdline null) — the handle IS identity proof; no verification needed.
test("stopEntryDisposition: alive + ps failed + tracked child IS the rec pid → kill-then-delete (keep upgraded)", () => {
  const d = stopEntryDisposition(4242, rec(4242), true, null);
  assert.deepEqual(d, { action: "kill-then-delete", pid: 4242 });
});

// Strongest #2 claim: the in-memory handle is first-class proof — even when
// `ps` succeeds and reports a FOREIGN-LOOKING cmdline (torn ps output, or a
// cmdline shape the predicate can't match), our spawned child's pid must be
// killed. Without the trackedPid===rec.pid branch this falls through to the
// predicate → `delete` (no signal) → our ssh strands.
test("stopEntryDisposition: tracked child IS the rec pid beats a foreign-looking cmdline → kill-then-delete", () => {
  const d = stopEntryDisposition(4242, rec(4242), true, FOREIGN_CMD);
  assert.deepEqual(d, { action: "kill-then-delete", pid: 4242 });
});

test("stopEntryDisposition: alive + ps failed + child tracks a DIFFERENT pid → keep (unverifiable)", () => {
  // child.pid 5555 is killed separately by the caller; rec's 4242 stays.
  const d = stopEntryDisposition(5555, rec(4242), true, null);
  assert.deepEqual(d, { action: "keep" });
});

test("stopEntryDisposition: alive + ps failed + no tracked child → keep", () => {
  const d = stopEntryDisposition(undefined, rec(4242), true, null);
  assert.deepEqual(d, { action: "keep" });
});

test("stopEntryDisposition: dead pid → delete only (no signal, stale entry dropped)", () => {
  const d = stopEntryDisposition(undefined, rec(4242), false, null);
  assert.deepEqual(d, { action: "delete" });
});

test("stopEntryDisposition: alive + verifiably our spawn → kill-then-delete", () => {
  const d = stopEntryDisposition(undefined, rec(4242), true, OUR_CMD);
  assert.deepEqual(d, { action: "kill-then-delete", pid: 4242 });
});

test("stopEntryDisposition: alive + verified foreign (pid reuse) → delete WITHOUT signal", () => {
  // Foreign ssh sharing nothing of the spawn fingerprint → the entry is stale
  // and dropped, but the live pid must NEVER be signalled.
  const d = stopEntryDisposition(undefined, rec(4242), true, FOREIGN_CMD);
  assert.deepEqual(d, { action: "delete" });
  // stronger: a non-ssh process merely holding the keyPath → still no kill
  const rsync = `rsync -e "ssh -i /keys/k1" src/ u@h:dst/`;
  assert.deepEqual(stopEntryDisposition(undefined, rec(4242), true, rsync), {
    action: "delete",
  });
});

/* ------------------------------------------------------------------ */
/* #16: bind-conflict — evidence from stderr + holder disposition        */
/* ------------------------------------------------------------------ */

// (a) self-bounding fatal: the channels.c local-listener failure line is
// client-side and carries the real local port → local-bind STANDALONE.
test("bindConflictEvidence: channel_setup_fwd_listener_tcpip alone → local-bind{port}", () => {
  assert.deepEqual(
    bindConflictEvidence(
      "channel_setup_fwd_listener_tcpip: cannot listen to port: 8080\n",
    ),
    { kind: "local-bind", port: 8080 },
  );
});

// Full modern tail (per-address line + fatal marker + aggregate) — still
// local-bind with the port; the fatal marker is what makes it evidence.
test("bindConflictEvidence: real -L EADDRINUSE tail (bind[..]: + channel_setup + Could not request) → local-bind{port}", () => {
  const tail =
    "bind [127.0.0.1]:8080: Address already in use\n" +
    "channel_setup_fwd_listener_tcpip: cannot listen to port: 8080\n" +
    "Could not request local forwarding.\n";
  assert.deepEqual(bindConflictEvidence(tail), {
    kind: "local-bind",
    port: 8080,
  });
});

// The -R refusal is a client-side WARNING line (clientloop.c), self-bounding
// fatal under ExitOnForwardFailure → remote-bind (report-only).
test("bindConflictEvidence: `Warning: remote port forwarding failed` → remote-bind with the SERVER port", () => {
  assert.deepEqual(
    bindConflictEvidence(
      "Warning: remote port forwarding failed for listen port 9999\n",
    ),
    { kind: "remote-bind", port: 9999 },
  );
});

// (6) mixed tail: both fatal markers present — local-bind wins (actionable,
// lsof-resolvable). Pinned relative order.
test("bindConflictEvidence: mixed channel_setup + Warning tail → local-bind (actionable wins)", () => {
  const tail =
    "Warning: remote port forwarding failed for listen port 9999\n" +
    "channel_setup_fwd_listener_tcpip: cannot listen to port: 8080\n";
  assert.deepEqual(bindConflictEvidence(tail), {
    kind: "local-bind",
    port: 8080,
  });
});

// THE medium core (b/c): a per-address `bind [x]:y:` line is NON-FATAL —
// getaddrinfo iteration continues and ssh may bind the other address and
// keep running. It is never evidence and never a port source — only fatal
// markers classify, and the marker's own port is authoritative; a stale
// line alone (or with bare bind:/EADDRINUSE lines) is stale output.
test("bindConflictEvidence: stale per-address/bind-only lines WITHOUT a fatal marker → none", () => {
  assert.equal(
    bindConflictEvidence("bind [127.0.0.1]:8080: Address already in use\n")
      .kind,
    "none",
  );
  assert.equal(
    bindConflictEvidence("bind [::1]:9222: Address already in use\n").kind,
    "none",
  );
  assert.equal(
    bindConflictEvidence("bind: Address already in use\n").kind,
    "none",
  );
  assert.equal(
    bindConflictEvidence("foo: Address already in use").kind,
    "none",
  );
  // a partially-occupied-port session tail: ssh bound ::1 and ran on — its
  // later unrelated exit must not be misdiagnosed
  const stale =
    "bind [127.0.0.1]:8080: Address already in use\n" +
    "debug1: Entering interactive session.\n";
  assert.equal(bindConflictEvidence(stale).kind, "none");
});

// (d) aggregate fatal marker carries NO port — and there is no hint
// recovery: `Could not request` WITHOUT `cannot listen` means the failing
// listener died pre-bind, so any co-present `bind [x]:y:` line is provably
// stale (an earlier partial bind). The port must stay undefined — a stale
// line must never set it; the caller probes all -L ports instead.
test("bindConflictEvidence: `Could not request local forwarding.` → local-bind, port undefined even with a stale bind[..] line", () => {
  const lone = bindConflictEvidence("Could not request local forwarding.\n");
  assert.equal(lone.kind, "local-bind");
  assert.equal(lone.kind === "local-bind" ? lone.port : 0, undefined);
  const withStale = bindConflictEvidence(
    "bind [127.0.0.1]:8080: Address already in use\n" +
      "Could not request local forwarding.\n",
  );
  assert.equal(withStale.kind, "local-bind");
  assert.equal(
    withStale.kind === "local-bind" ? withStale.port : 0,
    undefined, // the stale 8080 line must NOT leak into the port
  );
});

// Precedence pin: a real `cannot listen` port beats co-present stale
// bind[..] lines — channel_setup is checked first and carries the real port.
test("bindConflictEvidence: channel_setup port wins over a co-present stale bind[..] line", () => {
  const tail =
    "bind [127.0.0.1]:8080: Address already in use\n" +
    "channel_setup_fwd_listener_tcpip: cannot listen to port: 9090\n" +
    "Could not request local forwarding.\n";
  assert.deepEqual(bindConflictEvidence(tail), {
    kind: "local-bind",
    port: 9090, // real failed port — not the stale 8080
  });
});

// (e) older aggregate fatal shape kept: `bind: cannot listen to port:` is
// self-bounding → local-bind standalone.
test("bindConflictEvidence: `bind: cannot listen to port: N` → local-bind with port (legacy fatal shape)", () => {
  assert.deepEqual(
    bindConflictEvidence("bind: cannot listen to port: 8080\n"),
    { kind: "local-bind", port: 8080 },
  );
});

// A clean/auth-failure tail and an empty tail are not bind conflicts.
// A bare `Address already in use` line is stale output — covered above.
test("bindConflictEvidence: non-bind stderr → none", () => {
  assert.equal(
    bindConflictEvidence("Permission denied (publickey).").kind,
    "none",
  );
  assert.equal(
    bindConflictEvidence(
      "ssh: connect to host ex.com port 22: Connection refused",
    ).kind,
    "none",
  );
  assert.equal(bindConflictEvidence("").kind, "none");
});

// THE #16 core: a holder matching THIS tunnel's full spawn config may be
// killed (untracked orphan / duplicate); anything weaker is a REPORT —
// never a signal. isOurs ∧ killPidMatches is the Unit-B-strength predicate.
test("portHolderDisposition: our exact spawn config → ours (killable)", () => {
  const d = portHolderDisposition(tunnel(), 4242, OUR_CMD);
  assert.deepEqual(d, { kind: "ours", pid: 4242 });
});

test("portHolderDisposition: sibling tunnel sharing keyPath but different ports → foreign, NEVER killed", () => {
  // Same key, same host, different forward: killPidMatches would pass on
  // key+markers alone — the isOurs conjunction is what keeps a sibling's
  // live ssh alive.
  const sibling = `ssh -i /keys/k1 ${SPAWN_FLAGS} u@host.example -L 2222:localhost:22`;
  const d = portHolderDisposition(tunnel(), 4242, sibling);
  assert.equal(d.kind, "foreign");
  assert.match(d.kind === "foreign" ? d.desc : "", /ssh/);
});

test("portHolderDisposition: non-ssh foreign holder → foreign (report, never signal)", () => {
  const d = portHolderDisposition(
    tunnel(),
    4242,
    "node /usr/bin/dev-server --port 8080",
  );
  assert.equal(d.kind, "foreign");
});

// A pid lsof found but ps could not read is UNVERIFIABLE — identity can
// never be established on weaker evidence, so it is reported, not killed.
test("portHolderDisposition: ps failed (cmdline null) → unverifiable, never a kill", () => {
  const d = portHolderDisposition(tunnel(), 4242, null);
  assert.deepEqual(d, { kind: "unverifiable", pid: 4242 });
});

test("portHolderDisposition: interactive ssh lacking spawn markers → foreign even with our key", () => {
  const d = portHolderDisposition(
    tunnel(),
    4242,
    "ssh -i /keys/k1 u@host.example -L 8080:localhost:80",
  );
  assert.equal(d.kind, "foreign"); // argv/ports match but no BatchMode/ExitOnForwardFailure fingerprint
});

/* ------------------------------------------------------------------ */
/* Dead-pid registry hygiene under corrupt placeholders (routed Unit E) */
/* ------------------------------------------------------------------ */

// A DEAD pid under a placeholder is stale-only: no orphan can exist, so the
// entry is dropped (conditional deleteIf in the caller). A LIVE pid is
// never touched — it may back a still-forwarding ssh.
test("corruptEntryAction: dead pid → delete-stale; live pid → keep, never signal", () => {
  assert.deepEqual(corruptEntryAction(false), { action: "delete-stale" });
  assert.deepEqual(corruptEntryAction(true), { action: "keep" });
});
