import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, test } from "node:test";
import { readEnvelopes, receive, rpc, rpcOne, RpcError, runCommand } from "../src/signal/cli.ts";

const FAKE = { bin: join(import.meta.dirname, "fixtures", "fake-signal-cli"), account: "+4900000000" };
const MISSING = { bin: "/nonexistent/signal-cli", account: "+4900000000" };
const dir = mkdtempSync(join(tmpdir(), "signal-cli-test-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const ENV = [
  "FAKE_HANG",
  "FAKE_RECEIVE_FAIL",
  "FAKE_RPC_CRASH",
  "FAKE_RPC_GARBAGE",
  "FAKE_RPC_ERROR_METHOD",
  "FAKE_COMMAND_FAIL",
  "FAKE_QUEUE",
];
afterEach(() => ENV.forEach((k) => delete process.env[k]));

const spool = () => join(dir, `receive-${Math.random()}.jsonl`);

function queue(envelopes: object[]) {
  process.env.FAKE_QUEUE = join(dir, `queue-${Math.random()}.json`);
  writeFileSync(process.env.FAKE_QUEUE, JSON.stringify(envelopes));
}

test("rpc answers each request in order", async () => {
  const out = await rpc(FAKE, [{ method: "listGroups" }, { method: "noSuchMethod" }, { method: "sendSyncRequest" }]);
  assert.equal(out[0].ok, true);
  assert.equal(out[1].ok, false);
  assert.ok(!out[1].ok && out[1].error instanceof RpcError && out[1].error.code === -32601);
  assert.equal(out[2].ok, true);
});

test("rpc ignores log lines, notifications and unknown ids", async () => {
  process.env.FAKE_RPC_GARBAGE = "1";
  const out = await rpc(FAKE, [{ method: "listGroups" }, { method: "sendSyncRequest" }]);
  assert.deepEqual(
    out.map((o) => o.ok),
    [true, true],
  );
});

test("rpc rejects when signal-cli exits before answering everything", async () => {
  process.env.FAKE_RPC_CRASH = "1";
  await assert.rejects(
    rpc(FAKE, [{ method: "listGroups" }, { method: "listGroups" }]),
    /exited before answering.*boom/s,
  );
});

test("rpcOne throws the request's error", async () => {
  process.env.FAKE_RPC_ERROR_METHOD = "listGroups";
  await assert.rejects(rpcOne(FAKE, "listGroups"), (err: unknown) => err instanceof RpcError && err.code === -1);
});

test("rpc kills a hanging signal-cli after the timeout", async () => {
  process.env.FAKE_HANG = "1";
  const started = Date.now();
  await assert.rejects(rpc(FAKE, [{ method: "listGroups" }], 300), /SIGKILL/);
  assert.ok(Date.now() - started < 5000);
});

test("a missing binary is reported clearly", async () => {
  await assert.rejects(rpc(MISSING, [{ method: "listGroups" }]), /Could not start signal-cli/);
  await assert.rejects(receive(MISSING, spool()), /Could not start signal-cli/);
  await assert.rejects(runCommand(MISSING, ["unregister"]), /Could not start signal-cli/);
});

test("receive returns the envelopes printed before a failure", async () => {
  queue([{ timestamp: 1, dataMessage: { timestamp: 1, message: "one" } }]);
  process.env.FAKE_RECEIVE_FAIL = "1";
  const envelopes = await receive(FAKE, spool());
  assert.equal(envelopes.length, 1);
});

test("receive leaves signal-cli's output in the spool file and reports its pid", async () => {
  queue([
    { timestamp: 1, dataMessage: { timestamp: 1, message: "one" } },
    { timestamp: 2, dataMessage: { timestamp: 2, message: "two" } },
  ]);
  const file = spool();
  let pid = 0;
  const envelopes = await receive(FAKE, file, { onSpawn: (p) => (pid = p) });
  assert.ok(pid > 0);
  assert.deepEqual(
    envelopes.map((e) => e.timestamp),
    [1, 2],
  );
  assert.deepEqual(readEnvelopes(file), envelopes);
  assert.equal(existsSync(`${file}.err`), false);
});

test("readEnvelopes skips log lines and a cut-off last line", () => {
  const file = spool();
  writeFileSync(
    file,
    [
      "INFO something",
      JSON.stringify({ envelope: { timestamp: 7 } }),
      JSON.stringify({ account: "+4900000000" }),
      '{"envelope":{"timest',
    ].join("\n"),
  );
  assert.deepEqual(readEnvelopes(file), [{ timestamp: 7 }]);
  assert.deepEqual(readEnvelopes(join(dir, "missing.jsonl")), []);
});

test("receive rejects on failure when nothing was printed", async () => {
  process.env.FAKE_RECEIVE_FAIL = "1";
  await assert.rejects(receive(FAKE, spool()), /receive failed.*Connection closed/s);
  assert.deepEqual(
    readdirSync(dir).filter((f) => f.endsWith(".err")),
    [],
  );
});

test("receive is killed after its timeout", async () => {
  process.env.FAKE_HANG = "1";
  await assert.rejects(receive(FAKE, spool(), { timeoutMs: 300 }), /SIGKILL/);
});

test("runCommand reports the exit code and stderr", async () => {
  assert.equal(await runCommand(FAKE, ["unregister"]), "");
  process.env.FAKE_COMMAND_FAIL = "1";
  await assert.rejects(runCommand(FAKE, ["unregister"]), /unregister failed \(exit 1\).*Network failure/s);
  delete process.env.FAKE_COMMAND_FAIL;
  process.env.FAKE_HANG = "1";
  await assert.rejects(runCommand(FAKE, ["unregister"], 300), /SIGKILL/);
});
