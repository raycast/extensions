import { test } from "node:test";
import assert from "node:assert/strict";
import {
  connectionFieldsChanged,
  decideSave,
  decideToggle,
  parsePortRows,
  startAllVerdict,
  validateSetupForm,
} from "./ui-decisions";
import { CORRUPT_KEYPATH } from "./tunnels";
import type { TunnelConfig } from "../types";

// src/ssh.ts touches `environment.supportPath` at module scope — it cannot be
// imported under plain node. The reconnect cap is a stable contract (cap-10,
// MAX_RECONNECT_ATTEMPTS in src/ssh.ts); keep the literal in sync.
const MAX_RECONNECT_ATTEMPTS = 10;

function tunnel(over: Partial<TunnelConfig> = {}): TunnelConfig {
  return {
    id: "t1",
    name: "one",
    host: "u@h",
    ports: [{ local: 8080, remote: 80, direction: "L" }],
    keyPath: "/keys/k1",
    enabled: true,
    attempts: 0,
    ...over,
  };
}

const FORM = {
  name: "one",
  host: "u@h",
  ports: [{ local: 8080, remote: 80, direction: "L" as const }],
  keyPath: "/keys/k1",
};

/* ------------------------------------------------------------------ */
/* connectionFieldsChanged — #9 restart boundary                        */
/* ------------------------------------------------------------------ */

test("connectionFieldsChanged: rename-only is NOT a connection change (#9)", () => {
  assert.equal(
    connectionFieldsChanged(tunnel(), { ...FORM, name: "totally new name" }),
    false,
  );
});

test("connectionFieldsChanged: host/keyPath/ports each ARE connection changes", () => {
  assert.equal(
    connectionFieldsChanged(tunnel(), { ...FORM, host: "u@other" }),
    true,
  );
  assert.equal(
    connectionFieldsChanged(tunnel(), { ...FORM, keyPath: "/keys/k2" }),
    true,
  );
  assert.equal(
    connectionFieldsChanged(tunnel(), {
      ...FORM,
      ports: [{ local: 9090, remote: 80, direction: "L" }],
    }),
    true,
  );
  assert.equal(
    connectionFieldsChanged(tunnel(), {
      ...FORM,
      ports: [{ local: 8080, remote: 80, direction: "R" }], // direction flip
    }),
    true,
  );
  assert.equal(
    connectionFieldsChanged(tunnel(), {
      ...FORM,
      ports: [
        { local: 8080, remote: 80, direction: "L" },
        { local: 9090, remote: 90, direction: "R" }, // added mapping
      ],
    }),
    true,
  );
  assert.equal(connectionFieldsChanged(tunnel(), FORM), false);
});

/* ------------------------------------------------------------------ */
/* decideSave — #1 (merged object is the source), #9, #11, routed items   */
/* ------------------------------------------------------------------ */

test("decideSave add: appends a new enabled tunnel, spawn decision", () => {
  const d = decideSave({
    editing: null,
    form: FORM,
    stored: [tunnel({ id: "a" })],
    newId: "new-1",
  });
  assert.equal(d.kind, "spawn");
  assert.equal(d.all.length, 2);
  assert.equal(d.tunnel.id, "new-1");
  assert.equal(d.tunnel.enabled, true);
  assert.equal(d.tunnel.attempts, 0);
});

test("decideSave update: merged FRESH enabled=false → stop-only, never spawn (#1)", () => {
  // mount-time editing was ENABLED, but the user toggled it OFF in the menu
  // bar while the form was open → stored says disabled. The old code decided
  // on the stale `config.enabled` and spawned a disabled tunnel (≤30s -R
  // exposure). The merged object must win.
  const editing = tunnel({ enabled: true });
  const stored = [tunnel({ enabled: false })];
  const d = decideSave({
    editing,
    form: { ...FORM, host: "u@changed" }, // connection change too — worst case
    stored,
    newId: "x",
  });
  assert.equal(d.kind, "stop-only", "disabled merged config must never spawn");
  assert.equal(d.tunnel.enabled, false);
  // and the persisted item is the merged one
  assert.equal(d.all[0].enabled, false);
});

test("decideSave update: enabled merged + connection change → stop-then-spawn on merged object", () => {
  const d = decideSave({
    editing: tunnel(),
    form: { ...FORM, keyPath: "/keys/k2" },
    stored: [tunnel()],
    newId: "x",
  });
  assert.equal(d.kind, "stop-then-spawn");
  assert.equal(d.tunnel.keyPath, "/keys/k2");
  assert.equal(d.all[0].keyPath, "/keys/k2");
});

test("decideSave update: rename-only → idle — NO stop, NO spawn (#9)", () => {
  const d = decideSave({
    editing: tunnel(),
    form: { ...FORM, name: "renamed" },
    stored: [tunnel()],
    newId: "x",
  });
  assert.equal(d.kind, "idle");
  assert.equal(d.tunnel.name, "renamed");
  assert.equal(d.all[0].name, "renamed");
});

test("decideSave update: !changed carries fresh attempts AND nextRetryAt (routed C1)", () => {
  // mid-backoff tunnel saved from edit → the persisted deadline used to be
  // dropped while attempts survived, erasing the backoff window.
  const editing = tunnel({ attempts: 3, nextRetryAt: 1_900_000_000_000 });
  const stored = [tunnel({ attempts: 4, nextRetryAt: 1_900_000_000_123 })];
  const d = decideSave({
    editing,
    form: { ...FORM, name: "rename while backing off" },
    stored,
    newId: "x",
  });
  assert.ok(d.kind === "idle");
  assert.equal(d.tunnel.attempts, 4); // fresh value, not mount-time 3
  assert.equal(d.tunnel.nextRetryAt, 1_900_000_000_123); // carried, not dropped
  assert.equal(d.all[0].nextRetryAt, 1_900_000_000_123); // reaches storage
});

test("decideSave update: changed → attempts reset 0 + nextRetryAt cleared IN STORAGE (routed C1 + #1)", () => {
  // a gave-up tunnel (attempts=10, backoff deadline persisted) edited+saved —
  // the reset used to be applied to the discarded `config` and never reached
  // storage. User intent to retry: the curve must actually reset.
  const stored = [
    tunnel({
      attempts: MAX_RECONNECT_ATTEMPTS,
      nextRetryAt: 1_900_000_000_000,
    }),
  ];
  const d = decideSave({
    editing: tunnel(),
    form: { ...FORM, host: "u@new" },
    stored,
    newId: "x",
  });
  assert.equal(d.kind, "stop-then-spawn");
  assert.equal(d.tunnel.attempts, 0);
  assert.equal(d.tunnel.nextRetryAt, undefined);
  assert.equal(d.tunnel.lastError, undefined);
  assert.equal(d.all[0].attempts, 0, "reset must reach the persisted item");
  assert.equal(d.all[0].nextRetryAt, undefined);
});

test("decideSave update: a DISABLED merged tunnel still resets on connection change", () => {
  const stored = [
    tunnel({ enabled: false, attempts: 10, nextRetryAt: 9_999_999_999_999 }),
  ];
  const d = decideSave({
    editing: tunnel({ enabled: true }),
    form: { ...FORM, host: "u@new" },
    stored,
    newId: "x",
  });
  assert.equal(d.kind, "stop-only"); // fresh disabled wins; old-config ssh dies
  assert.equal(d.tunnel.attempts, 0);
  assert.equal(d.tunnel.nextRetryAt, undefined);
});

test("decideSave update: editing id absent from stored → missing, persists nothing (#11)", () => {
  // tunnel deleted while the form was open — the old [...fresh, config]
  // fallback resurrected it as a "new" tunnel.
  const stored = [tunnel({ id: "a" })];
  const d = decideSave({
    editing: tunnel({ id: "gone" }),
    form: FORM,
    stored,
    newId: "x",
  });
  assert.equal(d.kind, "missing");
  assert.equal(d.all.length, 1, "must not append the deleted tunnel");
  assert.equal(d.all[0].id, "a");
});

test("decideSave update on a corrupt placeholder clears the derived corrupt field", () => {
  const placeholder = tunnel({
    corrupt: "no valid port mapping (all mappings invalid)",
    keyPath: CORRUPT_KEYPATH,
    enabled: false,
    ports: [],
  });
  const d = decideSave({
    editing: placeholder,
    form: { ...FORM, keyPath: "/keys/real" },
    stored: [placeholder],
    newId: "x",
  });
  // corrupt is derived-only — never write it onto the now-valid config.
  assert.ok(d.kind !== "missing");
  assert.equal(d.tunnel.corrupt, undefined);
  assert.equal(d.all[0].corrupt, undefined);
});

/* ------------------------------------------------------------------ */
/* decideToggle — #11 ghost guard, corrupt bail, nextRetryAt integrity    */
/* ------------------------------------------------------------------ */

test("decideToggle: absent id → missing (no tunnel object — the `?? t` ghost is gone)", () => {
  const stored = [tunnel({ id: "a" })];
  const d = decideToggle(stored, "deleted-elsewhere");
  assert.equal(d.kind, "missing");
  // no `tunnel` payload exists to spawn — the type itself makes the ghost
  // unreachable:
  assert.equal("tunnel" in d, false);
  assert.equal(d.all, stored, "nothing is written");
});

test("decideToggle: corrupt placeholder → corrupt bail (no enabled:true write)", () => {
  const stored = [
    tunnel({
      corrupt: "bad ports",
      name: "⚠ x (corrupt config)",
      enabled: false,
    }),
  ];
  const d = decideToggle(stored, "t1");
  assert.ok(d.kind === "corrupt");
  assert.match(d.name, /^⚠ /);
  // storage payload is the untouched array — enabled:false is never flipped:
  assert.equal(d.all[0].enabled, false);
  assert.equal(d.all[0], stored[0]);
});

test("decideToggle: enabled → disable decision keeps storage + stop id", () => {
  const stored = [tunnel({ enabled: true })];
  const d = decideToggle(stored, "t1");
  assert.equal(d.kind, "disable");
  assert.equal(d.tunnel.enabled, false);
  assert.equal(d.all[0].enabled, false);
});

test("decideToggle: disabled → enable resets attempts AND clears nextRetryAt", () => {
  // toggling-on used to persist attempts:0 while leaving a stored nextRetryAt
  // in the future — a torn state (inert only via the attempts:0 retryGate
  // short-circuit).
  const stored = [
    tunnel({
      enabled: false,
      attempts: 10,
      nextRetryAt: 9_999_999_999_999,
      lastError: "gave up",
    }),
  ];
  const d = decideToggle(stored, "t1");
  assert.equal(d.kind, "enable");
  assert.equal(d.tunnel.enabled, true);
  assert.equal(d.tunnel.attempts, 0);
  assert.equal(
    d.tunnel.nextRetryAt,
    undefined,
    "deadline must clear with the reset",
  );
  assert.equal(d.tunnel.lastError, undefined);
  assert.equal(d.all[0].nextRetryAt, undefined);
});

/* ------------------------------------------------------------------ */
/* startAllVerdict — backoff no-op must be reportable                     */
/* ------------------------------------------------------------------ */

test("startAllVerdict: enabled under cap, no deadline → spawn with clamped config", () => {
  const v = startAllVerdict(tunnel({ attempts: 2 }), Date.now(), 10);
  assert.equal(v.kind, "spawn");
  assert.equal(v.tunnel.attempts, 2);
});

test("startAllVerdict: inside a persisted backoff window → wait (surface, not silent)", () => {
  const now = Date.now();
  const t = tunnel({ attempts: 3, nextRetryAt: now + 30_000 });
  const v = startAllVerdict(t, now, 10);
  assert.ok(v.kind === "wait");
  assert.equal(v.retryAt, now + 30_000);
});

test("startAllVerdict: gave-up tunnel (attempts=10) gets the F-RR2 clamp → spawn", () => {
  // cap-10 is clamped to MAX-1 for Start-All (user intent to retry), so the
  // verdict is spawn — exactly what ensureRunning will do with it.
  const v = startAllVerdict(tunnel({ attempts: 10 }), Date.now(), 10);
  assert.equal(v.kind, "spawn");
  assert.equal(v.tunnel.attempts, 9);
});

test("startAllVerdict: corrupt placeholder → skip (never spawnable)", () => {
  const v = startAllVerdict(
    tunnel({ corrupt: "bad", enabled: false }),
    Date.now(),
    10,
  );
  assert.equal(v.kind, "skip");
});

/* ------------------------------------------------------------------ */
/* #19: setup-form validation — fields BEFORE port rows, aggregated     */
/* ------------------------------------------------------------------ */

const ROWS_OK = [{ local: "8080", remote: "80", direction: "L" as const }];

test("parsePortRows: empty rows skipped; all-empty → error; dup bind port per direction", () => {
  assert.deepEqual(
    parsePortRows([
      { local: "", remote: "", direction: "L" },
      { local: "8080", remote: "80", direction: "L" },
    ]).ports,
    [{ local: 8080, remote: 80, direction: "L" }],
  );
  assert.match(
    parsePortRows([{ local: "", remote: "", direction: "L" }]).error ?? "",
    /at least one/,
  );
  // duplicate LOCAL bind on -L rows is rejected
  assert.match(
    parsePortRows([
      { local: "8080", remote: "80", direction: "L" },
      { local: "8080", remote: "90", direction: "L" },
    ]).error ?? "",
    /Duplicate local port: 8080/,
  );
  // same port number on opposite directions binds DIFFERENT sides — allowed
  assert.equal(
    parsePortRows([
      { local: "8080", remote: "80", direction: "L" },
      { local: "9090", remote: "8080", direction: "R" },
    ]).error,
    null,
  );
  // decimal-only: hex/float/garbage rejected (F12)
  for (const bad of ["0x10", "1e3", "abc", "70000", "0"]) {
    assert.match(
      parsePortRows([{ local: bad, remote: "80", direction: "L" }]).error ?? "",
      /valid numbers/,
      bad,
    );
  }
});

// THE #19 core: field errors must come BEFORE port-row errors — the old
// order reported a bad port row and hid a bad host behind it.
test("validateSetupForm: field errors precede port-row errors (order pinned)", () => {
  const v = validateSetupForm({
    name: "",
    host: "no-at-sign",
    keyPath: "",
    rows: [{ local: "bad", remote: "", direction: "L" }],
  });
  const order = v.errors.map((e) =>
    /name/i.test(e)
      ? "name"
      : /Host/i.test(e)
        ? "host"
        : /SSH key/i.test(e)
          ? "key"
          : "ports",
  );
  assert.deepEqual(order, ["name", "host", "key", "ports"]);
});

test("validateSetupForm: aggregates multiple field errors where cheap", () => {
  const v = validateSetupForm({
    name: "",
    host: "bad host", // has space AND no @ — first host error only (aggregated by field)
    keyPath: "",
    rows: ROWS_OK,
  });
  assert.deepEqual(v.errors, [
    "Tunnel name must not be empty",
    'Host must be in the form "user@host"',
    "Please select an SSH key (private key file)",
  ]);
});

test("validateSetupForm: valid input → empty errors + parsed ports", () => {
  const v = validateSetupForm({
    name: "ok",
    host: "u@h",
    keyPath: "/keys/k1",
    rows: ROWS_OK,
  });
  assert.deepEqual(v.errors, []);
  assert.deepEqual(v.ports, [
    { local: 8080, remote: 80, direction: "L" as const },
  ]);
});

test("validateSetupForm: injected keyFileError lands BEFORE port errors; .pub rejected without fs", () => {
  const v = validateSetupForm({
    name: "ok",
    host: "u@h",
    keyPath: "/keys/k1",
    keyFileError: "Key file not found: /keys/k1",
    rows: [{ local: "bad", remote: "", direction: "L" }],
  });
  assert.deepEqual(v.errors[0], "Key file not found: /keys/k1");
  assert.match(v.errors[1] ?? "", /valid numbers/);
  // .pub needs no fs — pure check
  const pub = validateSetupForm({
    name: "ok",
    host: "u@h",
    keyPath: "/k.pub",
    rows: ROWS_OK,
  });
  assert.match(pub.errors[0] ?? "", /PUBLIC key/);
});
