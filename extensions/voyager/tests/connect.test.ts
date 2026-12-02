import assert from "node:assert/strict";
import { test } from "node:test";
import type { ClientResult } from "../src/lib/voyager/client.ts";
import { connect } from "../src/lib/voyager/connect.ts";
import type { ConnectDeps } from "../src/lib/voyager/connect.ts";

function helloResponse(status: "ok" | "unavailable" | "rejected" | "error", extra: object = {}): ClientResult {
  const error = status === "ok" ? undefined : { code: "internal", retryable: false };
  return {
    kind: "response",
    envelope: {
      protocolVersion: 2,
      requestId: "r",
      instanceId: "i",
      status,
      error,
      body: { app_version: "1", requests: ["hello"], ...extra },
    },
  };
}

function setup(script: ClientResult[], launchResult = true) {
  let clock = 0;
  const log: string[] = [];
  let probes = 0;
  const deps: ConnectDeps = {
    probe: async () => {
      log.push("probe");
      const result = script[Math.min(probes, script.length - 1)];
      probes += 1;
      return result;
    },
    launch: async () => {
      log.push("launch");
      return launchResult;
    },
    sleep: async (ms) => {
      log.push(`sleep ${ms}`);
      clock += ms;
    },
    now: () => clock,
  };
  return { deps, log };
}

test("does not launch the app when the socket answers immediately", async () => {
  const { deps, log } = setup([helloResponse("ok")]);
  const outcome = await connect(deps);
  assert.equal(outcome.kind, "ready");
  assert.deepEqual(log, ["probe"]);
});

test("launches once without a socket and polls every 250ms", async () => {
  const { deps, log } = setup([
    { kind: "no_socket" },
    { kind: "no_socket" },
    { kind: "no_socket" },
    helloResponse("ok"),
  ]);
  const outcome = await connect(deps);
  assert.equal(outcome.kind, "ready");
  assert.deepEqual(log, ["probe", "launch", "sleep 250", "probe", "sleep 250", "probe", "sleep 250", "probe"]);
});

test("ends as unreachable when not connected within 15 seconds", async () => {
  const { deps, log } = setup([{ kind: "no_socket" }]);
  const outcome = await connect(deps);
  assert.equal(outcome.kind, "unreachable");
  assert.equal(log.filter((entry) => entry === "launch").length, 1);
  assert.equal(log.filter((entry) => entry === "sleep 250").length, 60);
});

test("a failed launch immediately ends as unreachable", async () => {
  const { deps, log } = setup([{ kind: "no_socket" }], false);
  assert.equal((await connect(deps)).kind, "unreachable");
  assert.deepEqual(log, ["probe", "launch"]);
});

test("setup_required is reported without waiting", async () => {
  const response = helloResponse("unavailable");
  if (response.kind === "response") response.envelope.error = { code: "setup_required", retryable: true };
  const { deps } = setup([response]);
  assert.equal((await connect(deps)).kind, "setup_required");
});

test("an unparseable hello means update the extension", async () => {
  const { deps } = setup([helloResponse("ok", { requests: "bad" })]);
  assert.equal((await connect(deps)).kind, "update_extension");
  const malformed = setup([{ kind: "malformed" }]);
  assert.equal((await connect(malformed.deps)).kind, "update_extension");
});

test("protocol_mismatch picks the update target by the response version", async () => {
  const newer = helloResponse("rejected");
  if (newer.kind === "response") {
    newer.envelope.protocolVersion = 3;
    newer.envelope.error = { code: "protocol_mismatch", retryable: false };
  }
  assert.equal((await connect(setup([newer]).deps)).kind, "update_extension");
  const older = helloResponse("rejected");
  if (older.kind === "response") {
    older.envelope.protocolVersion = 1;
    older.envelope.error = { code: "protocol_mismatch", retryable: false };
  }
  assert.equal((await connect(setup([older]).deps)).kind, "update_app");
});
