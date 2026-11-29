import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SSH_TEST_DEADLINE_MS,
  REMOTE_PROOF_CMD,
  localPortGate,
  portHolderStatus,
  probeVerdict,
  sshTestArgs,
  stderrReason,
  verdictToast,
  type ProbeResult,
  type TestVerdict,
} from "./test-decision";

const BASE_ARGS = [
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

function args(over: Partial<Parameters<typeof sshTestArgs>[0]> = {}) {
  return sshTestArgs({
    keyPath: "/keys/id_ed25519",
    host: "u@ex.com",
    baseArgs: BASE_ARGS,
    forwardArgs: ["-L 8080:localhost:80", "-R 9090:localhost:9091"],
    ...over,
  });
}

const ended = (
  over: Partial<Extract<ProbeResult, { kind: "ended" }>> = {},
): ProbeResult => ({
  kind: "ended",
  code: 0,
  signal: null,
  spawnError: null,
  ...over,
});

const VERDICTS: TestVerdict[] = [
  { kind: "ok" },
  { kind: "auth-failed", reason: "denied" },
  { kind: "connect-failed", reason: "refused" },
  { kind: "stalled-timeout" },
  { kind: "already-running", port: 8080 },
  { kind: "port-busy", port: 8080 },
];

// --- probe argv (#13-stall substrate) ---

// -N forbids remote commands — the proof command is what makes the session
// provable, so -N MUST be dropped at the call site.
test("sshTestArgs: drops -N (remote command is the auth proof), keeps every other flag verbatim", () => {
  const a = args();
  assert.ok(!a.includes("-N"));
  for (const flag of BASE_ARGS.filter((f) => f !== "-N")) {
    assert.ok(a.includes(flag), `missing flag ${flag}`);
  }
});

test("sshTestArgs: -i keyPath, host, forward args, proof command last", () => {
  const a = args();
  assert.equal(a[0], "-i");
  assert.equal(a[1], "/keys/id_ed25519");
  assert.equal(a.at(-1), REMOTE_PROOF_CMD);
  assert.ok(a.indexOf("u@ex.com") < a.indexOf("-L 8080:localhost:80"));
  assert.ok(
    a.indexOf("-R 9090:localhost:9091") > a.indexOf("-L 8080:localhost:80"),
  );
  assert.ok(a.indexOf("-R 9090:localhost:9091") < a.length - 1);
});

// sleep 2 keeps the session open long enough for async -R refusals to go
// fatal under ExitOnForwardFailure — a bare `true` would let a refused -R
// exit-0. Pinned: changing REMOTE_PROOF_CMD or the deadline breaks these.
test("REMOTE_PROOF_CMD / deadline constants stay inside the <~15s invariant", () => {
  assert.equal(REMOTE_PROOF_CMD, "sleep 2");
  // must exceed ConnectTimeout(10s) + proof sleep(2s) so a legit slow path proves
  assert.ok(SSH_TEST_DEADLINE_MS >= 12_000);
  // lsof gate (≤2s parallel) + deadline stays under ~15s worst case
  assert.ok(SSH_TEST_DEADLINE_MS + 2_000 <= 15_500);
});

// --- probeVerdict — THE #13-stall core ---

// THE regression a deletion must trip: a deadline (live ssh, no auth
// round-trip — e.g. TCP accept then pre-auth stall) was SUCCESS in the old
// code. It must never map to ok.
test("probeVerdict: deadline hit with child alive → stalled-timeout, NEVER ok", () => {
  const v = probeVerdict({ kind: "deadline" }, "");
  assert.equal(v.kind, "stalled-timeout");
  assert.notEqual(v.kind, "ok");
});

// exit-0 on the proof session is the ONLY green path — it proves auth ran
// the remote command AND ExitOnForwardFailure already fatal-ed any failed
// forward inside that same session.
test("probeVerdict: ended code 0 → ok (auth + forwards proven in one shot)", () => {
  assert.deepEqual(probeVerdict(ended({ code: 0 }), ""), { kind: "ok" });
});

test("probeVerdict: auth rejection → auth-failed with stderr reason", () => {
  const v = probeVerdict(
    ended({ code: 255 }),
    "debug1: send_pubkey_test\r\nu@ex.com: Permission denied (publickey).",
  );
  assert.equal(v.kind, "auth-failed");
  if (v.kind === "auth-failed") {
    assert.match(v.reason ?? "", /Permission denied/i);
  }
});

test("probeVerdict: TCP failure / generic nonzero exit → connect-failed", () => {
  const v = probeVerdict(
    ended({ code: 255 }),
    "ssh: connect to host ex.com port 22: Connection refused",
  );
  assert.equal(v.kind, "connect-failed");
});

test("probeVerdict: non-auth-fail exit is connect-failed even with other stderr noise", () => {
  const v = probeVerdict(ended({ code: 1 }), "remote command failed");
  assert.equal(v.kind, "connect-failed");
});

// spawn 'error' (ENOENT/EACCES) may never emit 'exit' — it rides the same
// race channel and must land as connect-failed, not hang or stall.
test("probeVerdict: spawn error → connect-failed carrying the spawn message", () => {
  const v = probeVerdict(
    ended({ code: null, spawnError: "spawn ssh ENOENT" }),
    "",
  );
  assert.deepEqual(v, {
    kind: "connect-failed",
    reason: "spawn error: spawn ssh ENOENT",
  });
});

// A signal end means the probe was killed (save/unmount teardown, or our
// post-deadline kill racing the exit event) — honest failure, never ok.
test("probeVerdict: killed mid-probe (signal, code null) → connect-failed, not ok", () => {
  const v = probeVerdict(ended({ code: null, signal: "SIGTERM" }), "");
  assert.equal(v.kind, "connect-failed");
  if (v.kind === "connect-failed") {
    assert.match(v.reason ?? "", /SIGTERM/);
  }
});

// exit-0 wins over stderr noise — a proved session is authoritative.
test("probeVerdict: code 0 beats stderr that matches the auth-fail pattern", () => {
  assert.deepEqual(probeVerdict(ended({ code: 0 }), "Permission denied"), {
    kind: "ok",
  });
});

// --- localPortGate ---

test("localPortGate: first non-free -L binding wins in row order", () => {
  const v = localPortGate([
    { local: 1, status: "free" },
    { local: 2, status: "occupied" },
    { local: 3, status: "ours" },
  ]);
  assert.deepEqual(v, { kind: "port-busy", port: 2 });
});

test("localPortGate: ours → already-running (a proven live ssh, green)", () => {
  assert.deepEqual(localPortGate([{ local: 8080, status: "ours" }]), {
    kind: "already-running",
    port: 8080,
  });
});

test("localPortGate: all free → null (caller may spawn)", () => {
  assert.equal(
    localPortGate([
      { local: 1, status: "free" },
      { local: 2, status: "free" },
    ]),
    null,
  );
  assert.equal(localPortGate([]), null);
});

// --- portHolderStatus — the dying-probe gate filter ---

// THE routed-item core: a LIVE testChildren pid holding the -L port is a
// probe in its TERM window (or a concurrent probe) — it genuinely matches
// isOurs, but must NEVER read as "already-running" green. Excluded → free.
test("portHolderStatus: holder is a live test child → free, never ours", () => {
  assert.equal(portHolderStatus(true, true), "free");
  assert.equal(portHolderStatus(true, false), "free");
});

test("portHolderStatus: matching non-test holder → ours; non-matching → occupied", () => {
  assert.equal(portHolderStatus(false, true), "ours");
  assert.equal(portHolderStatus(false, false), "occupied");
});

// --- verdictToast ---

// THE display-side guard: green is only attached to proven outcomes. Map
// every verdict through and assert the style — a regression that paints an
// unproven outcome green (the original #13-stall UX bug) trips this.
test("verdictToast: success style ONLY for ok / already-running", () => {
  const styles = new Map(VERDICTS.map((v) => [v.kind, verdictToast(v).style]));
  assert.equal(styles.get("ok"), "success");
  assert.equal(styles.get("already-running"), "success");
  for (const kind of [
    "auth-failed",
    "connect-failed",
    "stalled-timeout",
    "port-busy",
  ] as const) {
    assert.equal(styles.get(kind), "failure", `${kind} must be failure`);
  }
});

test("verdictToast: stalled-timeout states the missing proof honestly", () => {
  const t = verdictToast({ kind: "stalled-timeout" });
  assert.match(t.title, /stall/i);
  assert.match(t.message ?? "", /auth|session|proof|slow/i);
});

test("verdictToast: failure verdicts carry the reason into the toast message", () => {
  const t = verdictToast({
    kind: "connect-failed",
    reason: "host unreachable",
  });
  assert.equal(t.message, "host unreachable");
});

// --- stderrReason ---

test("stderrReason: last two non-empty lines, undefined when empty", () => {
  assert.equal(stderrReason("line1\nline2\nline3\nline4"), "line3 line4");
  assert.equal(stderrReason("   \n \n"), undefined);
});
