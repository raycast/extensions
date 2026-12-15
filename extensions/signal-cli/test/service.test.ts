import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { SignalService, type ServiceOptions } from "../src/signal/service.ts";

const ALICE_UUID = "11111111-1111-4111-8111-111111111111";

const tempDirs: string[] = [];
after(() => tempDirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function setup(options: ServiceOptions = {}) {
  const dir = mkdtempSync(join(tmpdir(), "signal-service-"));
  tempDirs.push(dir);
  mkdirSync(join(dir, "signal-cli", "data"), { recursive: true });
  writeFileSync(
    join(dir, "signal-cli", "data", "accounts.json"),
    JSON.stringify({
      accounts: [{ number: "+4900000000", uuid: "00000000-0000-4000-8000-000000000000", path: "123456" }],
    }),
  );
  writeFileSync(join(dir, "signal-cli", "data", "123456"), JSON.stringify({ deviceId: 3 }));
  const configPath = join(dir, "config.json");
  writeFileSync(
    configPath,
    JSON.stringify({
      account: "+4900000000",
      signalCli: join(import.meta.dirname, "fixtures", "fake-signal-cli"),
      signalDataDir: join(dir, "signal-cli"),
    }),
  );
  process.env.FAKE_LOG = join(dir, "calls.log");
  process.env.FAKE_QUEUE = join(dir, "queue.json");
  const queue = (envelopes: unknown[]) => writeFileSync(process.env.FAKE_QUEUE!, JSON.stringify(envelopes));
  const calls = () =>
    readFileSync(process.env.FAKE_LOG!, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
  return { service: new SignalService(join(dir, "data"), configPath, options), queue, calls, dir, configPath };
}

test("sync receives once, stores messages and requests contacts on first run", async () => {
  const { service, queue, calls } = setup();
  queue([{ timestamp: 1000, dataMessage: { timestamp: 1000, message: "Hallo" } }]);
  assert.deepEqual(await service.sync(), { ran: true, received: 1 });
  assert.equal(service.health().unread, 1);
  assert.equal(service.unread()[0].body, "Hallo");
  const log = calls();
  assert.equal(log[0].cli, "receive");
  assert.ok(log[0].args.includes("--ignore-avatars") && log[0].args.includes("--ignore-stickers"));
  assert.equal(log[1].method, "sendSyncRequest");

  // Second sync: nothing queued, contacts are due because they were never refreshed.
  assert.deepEqual(await service.sync(), { ran: true, received: 0 });
  assert.equal(service.conversations()[0].name, "Alice Example");
  assert.deepEqual(
    calls()
      .slice(-2)
      .map((c) => c.method),
    ["listContacts", "listGroups"],
  );
});

test("a sync is skipped while another one holds the lock", async () => {
  const { service } = setup();
  const [a, b] = await Promise.all([service.sync(), service.sync()]);
  assert.deepEqual([a.ran, b.ran].sort(), [false, true]);
});

test("send, react and markRead run signal-cli and update the store", async () => {
  const { service, queue, calls } = setup();
  queue([{ timestamp: 1000, dataMessage: { timestamp: 1000, message: "Hallo" } }]);
  await service.sync();
  const conv = `u:${ALICE_UUID}`;

  const sent = await service.send({
    conversationId: conv,
    message: "Antwort",
    quote: { authorKey: ALICE_UUID, timestamp: 1000, text: "Hallo" },
  });
  assert.deepEqual(sent, { timestamp: 1765900000000, failed: [] });
  const sendCall = calls().find((c) => c.method === "send");
  assert.deepEqual(sendCall.params, {
    recipient: [ALICE_UUID],
    message: "Antwort",
    quoteTimestamp: 1000,
    quoteAuthor: ALICE_UUID,
    quoteMessage: "Hallo",
  });

  await service.react({ conversationId: conv, targetAuthorKey: ALICE_UUID, targetTimestamp: 1000, emoji: "👍" });
  const result = await service.markRead(conv);
  assert.deepEqual(result, { marked: 1, errors: [] });
  assert.deepEqual(calls().find((c) => c.method === "sendReceipt").params, {
    recipient: ALICE_UUID,
    targetTimestamp: [1000],
    type: "read",
  });

  const [newest, original] = service.messages(conv) as unknown as {
    body: string;
    outgoing: boolean;
    reactions: { emoji: string }[];
  }[];
  assert.equal(newest.body, "Antwort");
  assert.equal(newest.outgoing, true);
  assert.deepEqual(
    original.reactions.map((r) => r.emoji),
    ["👍"],
  );
  assert.equal(service.health().unread, 0);
});

test("note to self uses noteToSelf", async () => {
  const { service, calls } = setup();
  await service.send({ conversationId: "u:00000000-0000-4000-8000-000000000000", message: "memo" });
  assert.deepEqual(calls().find((c) => c.method === "send").params, { noteToSelf: true, message: "memo" });
});

test("with read receipts off, markRead only updates the store", async () => {
  const { service, queue, calls } = setup({ sendReadReceipts: false });
  queue([{ timestamp: 1000, dataMessage: { timestamp: 1000, message: "Hallo" } }]);
  await service.sync();
  assert.deepEqual(await service.markRead(`u:${ALICE_UUID}`), { marked: 1, errors: [] });
  assert.equal(service.health().unread, 0);
  assert.equal(
    calls().find((c) => c.method === "sendReceipt"),
    undefined,
  );
});

test("downloadAttachments: false passes --ignore-attachments", async () => {
  const { service, calls } = setup({ downloadAttachments: false });
  await service.sync();
  assert.ok(calls()[0].args.includes("--ignore-attachments"));
  const other = setup();
  await other.service.sync();
  assert.ok(!other.calls()[0].args.includes("--ignore-attachments"));
});

test("keepDays deletes older messages after a sync", async () => {
  const { service, queue } = setup({ keepDays: 30 });
  const old = Date.now() - 40 * 86_400_000;
  const recent = Date.now() - 86_400_000;
  queue([
    { timestamp: old, dataMessage: { timestamp: old, message: "alt" } },
    { timestamp: recent, dataMessage: { timestamp: recent, message: "neu" } },
  ]);
  await service.sync();
  const bodies = (service.messages(`u:${ALICE_UUID}`) as unknown as { body: string }[]).map((m) => m.body);
  assert.deepEqual(bodies, ["neu"]);
});

test("listDevices marks this device and renameDevice sends updateAccount", async () => {
  const { service, calls } = setup();
  const devices = await service.listDevices();
  assert.deepEqual(
    devices.map((d) => [d.id, d.isThisDevice]),
    [
      [1, false],
      [3, true],
    ],
  );
  await service.renameDevice("  Neuer Name ");
  assert.deepEqual(calls().find((c) => c.method === "updateAccount").params, { deviceName: "Neuer Name" });
  await assert.rejects(service.renameDevice("  "));
});

test("unlink unregisters, deletes signal-cli data, the store and the config", async () => {
  const { service, calls, dir, configPath } = setup();
  await service.sync();
  assert.deepEqual(await service.unlink(), { unregisterError: undefined });
  const cli = calls()
    .map((c) => c.cli)
    .filter((c) => c === "unregister" || c === "deleteLocalAccountData");
  assert.deepEqual(cli, ["unregister", "deleteLocalAccountData"]);
  assert.ok(
    calls()
      .find((c) => c.cli === "deleteLocalAccountData")
      .args.includes("--ignore-registered"),
  );
  assert.equal(existsSync(configPath), false);
  assert.equal(existsSync(join(dir, "data", "signal.db")), false);
});

function age(path: string, ms: number) {
  const t = new Date(Date.now() - ms);
  utimesSync(path, t, t);
}

/** Pid of a process that has exited. */
async function deadPid(): Promise<number> {
  const child = spawn(process.execPath, ["-e", ""]);
  await once(child, "exit");
  return child.pid!;
}

test("a lock left by a sync that was cut off is taken over after 15 s", async () => {
  const { service, dir } = setup();
  const lock = join(dir, "data", "sync.lock");
  mkdirSync(lock);
  assert.equal((await service.sync()).ran, false); // fresh lock: another sync is running
  age(lock, 20_000);
  assert.equal((await service.sync()).ran, true);
  assert.equal(existsSync(lock), false);
});

test("a lock whose signal-cli has exited is taken over once its owner is quiet", async () => {
  const { service, dir } = setup();
  const lock = join(dir, "data", "sync.lock");
  mkdirSync(lock);
  writeFileSync(join(lock, "owner"), String(await deadPid()));
  assert.equal((await service.sync()).ran, false); // the owner may still be ingesting
  age(join(lock, "owner"), 20_000);
  assert.equal((await service.sync()).ran, true);
});

test("a lock is kept while its signal-cli runs, and the signal-cli is killed after 3 minutes", async () => {
  const { service, dir } = setup();
  const lock = join(dir, "data", "sync.lock");
  const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60_000)"]);
  try {
    mkdirSync(lock);
    writeFileSync(join(lock, "owner"), String(child.pid));
    age(join(lock, "owner"), 60_000);
    assert.equal((await service.sync()).ran, false);
    age(join(lock, "owner"), 4 * 60_000);
    const exited = once(child, "exit");
    assert.equal((await service.sync()).ran, true);
    assert.deepEqual(await exited, [null, "SIGKILL"]);
  } finally {
    child.kill("SIGKILL");
  }
});

test("messages a cut-off sync left in the spool are stored by the next sync", async () => {
  const { service, dir } = setup();
  const spool = join(dir, "data", "spool");
  mkdirSync(spool, { recursive: true });
  const line = (timestamp: number, message: string) =>
    JSON.stringify({ envelope: { sourceUuid: ALICE_UUID, timestamp, dataMessage: { timestamp, message } } });
  writeFileSync(join(spool, "receive-1.jsonl"), line(1000, "first") + "\n");
  writeFileSync(join(spool, "receive-2.jsonl"), line(2000, "second") + "\n" + line(1000, "first") + "\n");
  writeFileSync(join(spool, "receive-2.jsonl.err"), "INFO cut off\n");
  assert.deepEqual(await service.sync(), { ran: true, received: 3 });
  assert.deepEqual(
    service.unread().map((m) => m.body),
    ["first", "second"],
  );
  assert.deepEqual(readdirSync(spool), []);
});

test("NotSetUpError without a config or without signal-cli", () => {
  const dir = mkdtempSync(join(tmpdir(), "signal-service-"));
  tempDirs.push(dir);
  assert.throws(() => new SignalService(join(dir, "data"), join(dir, "missing.json")), { name: "NotSetUpError" });
  const configPath = join(dir, "config.json");
  writeFileSync(configPath, JSON.stringify({ account: "+4900000000", signalCli: join(dir, "no-signal-cli") }));
  assert.throws(() => new SignalService(join(dir, "data"), configPath), {
    name: "NotSetUpError",
    message: /signal-cli not found/,
  });
});

test("send refuses missing attachments and empty messages", async () => {
  const { service, calls } = setup();
  const conv = `u:${ALICE_UUID}`;
  await assert.rejects(
    service.send({ conversationId: conv, message: "x", attachments: ["/nonexistent.jpg"] }),
    /not a readable file/,
  );
  await assert.rejects(service.send({ conversationId: conv, message: "   " }), /Nothing to send/);
  await assert.rejects(service.send({ conversationId: "bogus", message: "x" }), /invalid conversation id/);
  assert.throws(calls); // signal-cli was never started, so nothing was logged
});

test("send reports recipients that failed", async () => {
  const { service } = setup();
  process.env.FAKE_SEND_FAILED = "1";
  try {
    const res = await service.send({ conversationId: `u:${ALICE_UUID}`, message: "hi" });
    assert.deepEqual(res.failed, ["+4933333333: UNREGISTERED_FAILURE"]);
  } finally {
    delete process.env.FAKE_SEND_FAILED;
  }
});

test("markRead reports receipt errors per author but still marks read", async () => {
  const { service, queue } = setup();
  queue([{ timestamp: 1000, dataMessage: { timestamp: 1000, message: "Hallo" } }]);
  await service.sync();
  process.env.FAKE_RPC_ERROR_METHOD = "sendReceipt";
  try {
    const res = await service.markRead(`u:${ALICE_UUID}`);
    assert.equal(res.marked, 1);
    assert.deepEqual(res.errors, [`${ALICE_UUID}: sendReceipt failed`]);
    assert.equal(service.health().unread, 0);
  } finally {
    delete process.env.FAKE_RPC_ERROR_METHOD;
  }
});

test("a failed contact refresh keeps the old contacts and records the sync error", async () => {
  const { service, queue } = setup();
  queue([{ timestamp: 1000, dataMessage: { timestamp: 1000, message: "Hallo" } }]);
  await service.sync();
  await service.refreshContacts();
  process.env.FAKE_RPC_ERROR_METHOD = "listContacts";
  try {
    await assert.rejects(service.refreshContacts(), /listContacts failed/);
  } finally {
    delete process.env.FAKE_RPC_ERROR_METHOD;
  }
  assert.equal(service.conversations()[0].name, "Alice Example");
});

test("a failing receive is recorded in health and the lock is released", async () => {
  const { service, dir } = setup();
  process.env.FAKE_RECEIVE_FAIL = "1";
  try {
    await assert.rejects(service.sync(), /Connection closed/);
  } finally {
    delete process.env.FAKE_RECEIVE_FAIL;
  }
  assert.match(service.health().lastSyncError ?? "", /Connection closed/);
  assert.equal(service.health().ok, false);
  assert.equal(existsSync(join(dir, "data", "sync.lock")), false);
  await service.sync();
  assert.equal(service.health().ok, true);
});
