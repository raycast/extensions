import assert from "node:assert/strict";
import { test } from "node:test";
import { asFailure, asFolderFailure, callBridge, classifyResponse, decideOpen } from "../src/lib/voyager/bridge.ts";
import type { BridgeDeps } from "../src/lib/voyager/bridge.ts";
import type { ClientResult } from "../src/lib/voyager/client.ts";
import type { ConnectOutcome } from "../src/lib/voyager/connect.ts";
import type { Envelope, HelloInfo } from "../src/lib/voyager/protocol.ts";
import { checkCompatibility } from "../src/lib/voyager/status.ts";

function hello(overrides: Partial<HelloInfo> = {}): HelloInfo {
  return {
    appVersion: "1",
    protocolVersion: 2,
    requests: ["hello", "work_catalog.list", "work_item.open"],
    ...overrides,
  };
}

function envelope(overrides: Partial<Envelope> = {}): Envelope {
  return { protocolVersion: 2, requestId: "r", instanceId: "i", status: "ok", body: {}, ...overrides };
}

test("version decision", () => {
  assert.equal(checkCompatibility(hello(), ["work_catalog.list"]), "ok");
  assert.equal(checkCompatibility(hello({ protocolVersion: 3 }), ["work_catalog.list"]), "update_extension");
  assert.equal(checkCompatibility(hello({ protocolVersion: 1 }), ["work_catalog.list"]), "update_app");
  assert.equal(checkCompatibility(hello(), ["folder.list"]), "update_app");
});

test("maps response status to a UI outcome", () => {
  const parse = (body: Record<string, unknown>) => (body.ok === true ? "value" : undefined);
  assert.deepEqual(classifyResponse(envelope({ body: { ok: true } }), parse), { kind: "ok", value: "value" });
  assert.deepEqual(classifyResponse(envelope(), parse), { kind: "update_extension" });
  assert.deepEqual(classifyResponse(envelope({ status: "empty" }), parse), { kind: "empty" });
  assert.deepEqual(
    classifyResponse(envelope({ status: "unavailable", error: { code: "setup_required", retryable: true } }), parse),
    { kind: "setup_required" },
  );
  assert.deepEqual(
    classifyResponse(envelope({ status: "unavailable", error: { code: "core_unavailable", retryable: true } }), parse),
    { kind: "failed", retryable: true },
  );
  assert.deepEqual(
    classifyResponse(envelope({ status: "rejected", error: { code: "unsupported_request", retryable: false } }), parse),
    { kind: "update_app" },
  );
  assert.deepEqual(
    classifyResponse(envelope({ status: "error", error: { code: "target_missing", retryable: false } }), parse),
    { kind: "target_missing" },
  );
  assert.deepEqual(
    classifyResponse(envelope({ status: "error", error: { code: "open_failed", retryable: false } }), parse),
    { kind: "open_failed" },
  );
  assert.deepEqual(
    classifyResponse(envelope({ status: "error", error: { code: "timed_out", retryable: true } }), parse),
    { kind: "timed_out" },
  );
  for (const code of [
    "stale_target",
    "location_unavailable",
    "location_permission_denied",
    "location_offline",
    "drive_disconnected",
    "full_disk_access_required",
  ] as const) {
    assert.deepEqual(classifyResponse(envelope({ status: "error", error: { code, retryable: true } }), parse), {
      kind: code,
    });
  }
});

test("open decision", () => {
  assert.deepEqual(decideOpen({ kind: "ok", value: "opened" }), { kind: "opened" });
  assert.deepEqual(decideOpen({ kind: "ok", value: "target_missing" }), { kind: "target_missing" });
  assert.deepEqual(decideOpen({ kind: "target_missing" }), { kind: "target_missing" });
  assert.deepEqual(decideOpen({ kind: "ok", value: "open_failed" }), { kind: "open_failed" });
  assert.deepEqual(decideOpen({ kind: "unreachable" }), { kind: "unreachable" });
});

test("picks only failures that need an informational view", () => {
  assert.equal(asFailure({ kind: "ok", value: 1 }), undefined);
  assert.equal(asFailure({ kind: "target_missing" }), undefined);
  assert.deepEqual(asFailure({ kind: "unreachable" }), { kind: "unreachable" });
});

test("folder failures distinguish a missing folder, a failed load, and a connection failure", () => {
  assert.equal(asFolderFailure({ kind: "empty" }), undefined);
  assert.deepEqual(asFolderFailure({ kind: "target_missing" }), { kind: "folder_missing" });
  assert.deepEqual(asFolderFailure({ kind: "open_failed" }), { kind: "folder_load_failed" });
  assert.deepEqual(asFolderFailure({ kind: "failed", retryable: true }), { kind: "folder_load_failed" });
  assert.deepEqual(asFolderFailure({ kind: "timed_out" }), { kind: "folder_timed_out" });
  assert.deepEqual(asFolderFailure({ kind: "unreachable" }), { kind: "unreachable" });
});

function bridgeDeps(connects: ConnectOutcome[], sends: ClientResult[]): BridgeDeps & { sent: number } {
  const state = { sent: 0, connected: 0 };
  return {
    get sent() {
      return state.sent;
    },
    connect: async () => connects[Math.min(state.connected++, connects.length - 1)],
    send: async () => sends[Math.min(state.sent++, sends.length - 1)],
  };
}

const ready: ConnectOutcome = { kind: "ready", hello: hello() };
const okResponse: ClientResult = { kind: "response", envelope: envelope({ body: { ok: true } }) };
const parseOk = (body: Record<string, unknown>) => (body.ok === true ? 1 : undefined);

test("sends the request when compatible and returns the result", async () => {
  const outcome = await callBridge("work_catalog.list", {}, parseOk, bridgeDeps([ready], [okResponse]));
  assert.deepEqual(outcome, { kind: "ok", value: 1 });
});

test("connection and compatibility failures never send the request", async () => {
  const unreachable = bridgeDeps([{ kind: "unreachable" }], [okResponse]);
  assert.deepEqual(await callBridge("work_catalog.list", {}, parseOk, unreachable), { kind: "unreachable" });
  assert.equal(unreachable.sent, 0);
  const old = bridgeDeps([ready], [okResponse]);
  assert.deepEqual(await callBridge("folder.list", { path: "/" }, parseOk, old), { kind: "update_app" });
  assert.equal(old.sent, 0);
});

test("reconnects once when the app quits right before a request", async () => {
  const deps = bridgeDeps([ready, ready], [{ kind: "no_socket" }, okResponse]);
  assert.deepEqual(await callBridge("work_catalog.list", {}, parseOk, deps), { kind: "ok", value: 1 });
  assert.equal(deps.sent, 2);
  const twice = bridgeDeps([ready], [{ kind: "no_socket" }]);
  assert.deepEqual(await callBridge("work_catalog.list", {}, parseOk, twice), { kind: "unreachable" });
});

test("a folder request timing out after connecting retains its timeout reason", async () => {
  const folderReady: ConnectOutcome = { kind: "ready", hello: hello({ requests: ["hello", "folder.list"] }) };
  const outcome = await callBridge(
    "folder.list",
    { path: "/" },
    parseOk,
    bridgeDeps([folderReady], [{ kind: "timeout" }]),
  );
  assert.deepEqual(asFolderFailure(outcome), { kind: "folder_timed_out" });
});
