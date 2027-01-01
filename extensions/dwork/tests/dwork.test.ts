import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import {
  Operation, type OperationState, lifecycleArgs, listWorkspaces, parseInventory,
  parsePrompt, resolveDwork, successfulActivation, verifyRegisteredFolder,
} from "../src/dwork.ts";

const row = { name: "sample", path: "/tmp/example", directory_available: true, status: "host_only",
  temporary_locked: false, target: null, members: [{ protected: false, kept: false }],
  containers: null, tasks: { running: 0, unresolved: 0 } };

function snapshot(rows = [row]) {
  return JSON.stringify({ schema_version: 1, scope: "registered",
    docker: { available: null, target: null, error: null }, workspaces: rows });
}

test("schema validation, unknown status, protection, no invented counts", () => {
  const unknown = { ...row, status: "future_status", members: [{ protected: false, kept: true }] };
  const inventory = parseInventory(snapshot([unknown]));
  assert.equal(inventory.workspaces[0].containers, null);
  assert.equal(inventory.workspaces[0].status, "future_status");
  assert.equal(inventory.workspaces[0].protected, true);
  assert.equal(inventory.workspaces[0].hostServices, undefined);
  const hostRow = { ...row, host_services: ["active", "inactive", "unavailable", "future-state"].map((state, index) =>
    ({ name: "host" + index, driver: "systemd-user", unit: "host" + index + ".service", state })) };
  const hostInventory = parseInventory(snapshot([hostRow]));
  assert.deepEqual(hostInventory.workspaces[0].hostServices, { active: 1, total: 4, unknown: 2 });
  assert.throws(() => parseInventory(snapshot([{ ...hostRow, host_services: [{ state: false }] } as never])));
  assert.deepEqual(parseInventory(snapshot([{ ...row, host_services: [] } as never])).workspaces[0].hostServices,
    { active: 0, total: 0, unknown: 0 });
  assert.throws(() => parseInventory(snapshot([{ ...row, name: "--help" }])));
  assert.throws(() => parseInventory(snapshot([{ ...row, path: "relative" }])));
  assert.throws(() => parseInventory(snapshot([row, row])));
  assert.throws(() => parseInventory(snapshot([{ ...row, tasks: { running: -1, unresolved: 0 } }])));
  assert.throws(() => parseInventory('{"schema_version":2}'));
});

test("lifecycle arguments are allowlisted and activation forced to confirm", () => {
  assert.deepEqual(lifecycleArgs("switch", "my-app"), ["switch", "my-app", "--confirm-plan"]);
  assert.deepEqual(lifecycleArgs("up", "foo"), ["up", "foo", "--confirm-plan"]);
  assert.deepEqual(lifecycleArgs("down", "foo"), ["down", "foo"]);
  assert.throws(() => lifecycleArgs("up", "--help"));
  assert.throws(() => lifecycleArgs("down", "foo;echo"));
  assert.throws(() => lifecycleArgs("scan" as never, "foo"));
  assert.equal(parsePrompt('{"id":"bad","pending":true,"prompt":"x"}'), undefined);
  assert.equal(parsePrompt(JSON.stringify({ id: "a".repeat(32), pending: "true", prompt: "x" })), undefined);
});

async function fixture(mode: "normal" | "late" | "abandon" | "overflow" | "stale") {
  const root = await mkdtemp(join(tmpdir(), "dwork-raycast-test-"));
  const file = join(root, "fake-dwork");
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("dwork 0.7.0"); process.exit(0); }
if (args[0] === "list") { console.log(${JSON.stringify(snapshot([{ ...row, path: root }]))}); process.exit(0); }
if (JSON.stringify(args) !== JSON.stringify(["switch", "sample", "--confirm-plan"])) process.exit(9);
const root = process.env.DWORK_FRONTEND_DIR;
const mode = ${JSON.stringify(mode)};
const ids = ["a".repeat(32), "b".repeat(32)];
function prompt(i) {
  const id = ids[i], question = "Apply live plan " + i + "?";
  if (mode === "overflow") process.stdout.write("x".repeat(530000));
  else console.log("Actual plan for prompt " + i + ": preserve others");
  const request = { id, pending: true, prompt: question };
  fs.writeFileSync(path.join(root, "prompt.json"), JSON.stringify(request));
  setTimeout(() => console.log(question + " [waiting for frontend confirmation]"), mode === "late" ? 800 : 0);
  const started = Date.now();
  const interval = setInterval(() => {
    let reply;
    try { reply = JSON.parse(fs.readFileSync(path.join(root, "reply.json"))); } catch {}
    if (reply?.id !== id) {
      if (Date.now() - started > 3000) { clearInterval(interval); console.log("Frontend confirmation expired; consent declined."); process.exit(0); }
      return;
    }
    clearInterval(interval);
    if (!reply.approve) { console.log("Cancelled; nothing changed."); process.exit(0); }
    console.log("Approved " + i);
    if (mode === "normal" && i === 0) setTimeout(() => prompt(1), 100);
    else process.exit(0);
  }, 50);
}
prompt(0);
`;
  await writeFile(file, script, { mode: 0o700 });
  const inventory = await listWorkspaces(file);
  const operation = new Operation(file, "switch", inventory.workspaces[0]);
  return { root, file, operation };
}

async function until(operation: Operation, condition: (state: OperationState) => unknown): Promise<OperationState> {
  const end = Date.now() + 7000;
  while (Date.now() < end) {
    const state = operation.snapshot();
    if (condition(state)) return state;
    await sleep(25);
  }
  throw new Error("Timed out waiting for fixture state: " + JSON.stringify(operation.snapshot()).slice(0, 1000));
}

test("actual subprocess: exact prompt IDs, multiple fresh confirmations", async () => {
  const f = await fixture("normal");
  try {
    assert.equal(await resolveDwork(f.file), f.file);
    assert.equal(await verifyRegisteredFolder(f.file, f.operation.workspace), await realpath(f.root));
    await f.operation.start();
    const first = await until(f.operation, (state) => state.prompt?.id === "a".repeat(32));
    assert.match(first.output, /Actual plan for prompt 0/);
    await assert.rejects(() => f.operation.answer("c".repeat(32), true));
    await f.operation.answer(first.prompt!.id, true);
    await assert.rejects(() => f.operation.answer(first.prompt!.id, true));
    const second = await until(f.operation, (state) => state.prompt?.id === "b".repeat(32));
    assert.match(second.output, /Actual plan for prompt 1/);
    await f.operation.answer(second.prompt!.id, true);
    const complete = await until(f.operation, (state) => !state.running);
    assert.equal(complete.approvals, 2);
    assert.equal(successfulActivation("switch", complete), true);
    assert.equal(successfulActivation("down", complete), false);
  } finally { f.operation.abandon(); await rm(f.root, { recursive: true, force: true }); }
});

test("late prompt marker means no approval until actual output arrived", async () => {
  const f = await fixture("late");
  try {
    await f.operation.start();
    await until(f.operation, (state) => state.output.includes("Actual plan"));
    await sleep(300);
    assert.equal(f.operation.snapshot().prompt, undefined);
    await assert.rejects(() => f.operation.answer("a".repeat(32), true));
    const ready = await until(f.operation, (state) => state.prompt !== undefined);
    assert.match(ready.output, /waiting for frontend confirmation/);
    await f.operation.answer(ready.prompt!.id, false);
    const complete = await until(f.operation, (state) => !state.running);
    assert.equal(complete.exitCode, 0);
    assert.equal(complete.declined, true);
    assert.equal(successfulActivation("switch", complete), false);
  } finally { f.operation.abandon(); await rm(f.root, { recursive: true, force: true }); }
});

test("closing the plan denies pending confirmation", async () => {
  const f = await fixture("abandon");
  try {
    await f.operation.start();
    await until(f.operation, (state) => state.prompt !== undefined);
    f.operation.abandon();
    const complete = await until(f.operation, (state) => !state.running);
    assert.equal(complete.approvals, 0);
    assert.equal(complete.declined, true);
    assert.match(complete.output, /Cancelled/);
  } finally { f.operation.abandon(); await rm(f.root, { recursive: true, force: true }); }
});

test("truncated output cannot be approved and is declined automatically", async () => {
  const f = await fixture("overflow");
  try {
    await f.operation.start();
    await until(f.operation, (state) => state.output.includes("Output limit exceeded"));
    await assert.rejects(() => f.operation.answer("a".repeat(32), true));
    const complete = await until(f.operation, (state) => !state.running);
    assert.equal(complete.approvals, 0);
    assert.equal(complete.declined, true);
    assert.equal(successfulActivation("switch", complete), false);
  } finally { f.operation.abandon(); await rm(f.root, { recursive: true, force: true }); }
});

test("changed registration or missing executable fails closed", async () => {
  const f = await fixture("stale");
  try {
    const changed = new Operation(f.file, "switch", { ...f.operation.workspace, path: "/tmp/other" });
    await changed.start();
    const failed = await until(changed, (state) => !state.running);
    assert.match(failed.error ?? "", /registration changed/);
    assert.equal(successfulActivation("switch", failed), false);
    await assert.rejects(() => verifyRegisteredFolder(f.file, changed.workspace), /registration changed/);
    await assert.rejects(() => resolveDwork("relative"), /absolute/);
    await assert.rejects(() => resolveDwork(join(f.root, "missing")), /not found/);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
