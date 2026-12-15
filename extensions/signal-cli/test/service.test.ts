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
import { removeLocalData, SignalService, type ServiceOptions } from "../src/signal/service.ts";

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
  const spool = join(dir, "data", "spool", "_4900000000");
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

test("a send or reaction that reaches nobody throws and stores nothing", async () => {
  const { service, queue } = setup();
  queue([{ timestamp: 1000, dataMessage: { timestamp: 1000, message: "Hallo" } }]);
  await service.sync();
  const conv = `u:${ALICE_UUID}`;
  process.env.FAKE_SEND_ALL_FAILED = "1";
  try {
    await assert.rejects(
      service.send({ conversationId: conv, message: "hi" }),
      /Message not delivered: .*NETWORK_FAILURE/,
    );
    await assert.rejects(
      service.react({ conversationId: conv, targetAuthorKey: ALICE_UUID, targetTimestamp: 1000, emoji: "👍" }),
      /Reaction not delivered/,
    );
  } finally {
    delete process.env.FAKE_SEND_ALL_FAILED;
  }
  const messages = service.messages(conv) as unknown as { outgoing: number; reactions: unknown[] }[];
  assert.deepEqual(
    messages.map((m) => [m.outgoing, m.reactions.length]),
    [[false, 0]],
  );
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

test("markRead keeps failed receipts queued and the next sync sends them", async () => {
  const { service, queue, calls } = setup();
  queue([{ timestamp: 1000, dataMessage: { timestamp: 1000, message: "Hallo" } }]);
  await service.sync();
  process.env.FAKE_RPC_ERROR_METHOD = "sendReceipt";
  try {
    const res = await service.markRead(`u:${ALICE_UUID}`);
    assert.equal(res.marked, 1);
    assert.deepEqual(res.errors, [`${ALICE_UUID}: sendReceipt failed`]);
    assert.equal(service.health().unread, 0);
    assert.deepEqual([...service.store.pendingReceipts()], [[ALICE_UUID, [1000]]]);
  } finally {
    delete process.env.FAKE_RPC_ERROR_METHOD;
  }
  await service.sync();
  assert.equal(service.store.pendingReceipts().size, 0);
  assert.equal(calls().filter((c) => c.method === "sendReceipt").length, 2);
});

test("a failed receipt is given up after 10 attempts", async () => {
  const { service } = setup();
  service.store.queueReceipts([{ authorKey: ALICE_UUID, sentAt: 1000 }]);
  process.env.FAKE_RPC_ERROR_METHOD = "sendReceipt";
  try {
    for (let i = 0; i < 9; i++) assert.equal((await service.flushReceipts()).length, 1);
    assert.equal(service.store.pendingReceipts().size, 1);
    await service.flushReceipts();
    assert.equal(service.store.pendingReceipts().size, 0);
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

test("sent messages take the chat's disappearing-message timer from signal-cli", async () => {
  // The fake answers every send with the same timestamp, so each chat gets its own store.
  const expiry = async (conversationId: string) => {
    const { service } = setup();
    await service.send({ conversationId, message: "hi" });
    return {
      ...(service.store.db
        .prepare("SELECT expires_in AS expiresIn, expires_at - sent_at AS ms FROM messages WHERE conversation_id = ?")
        .get(conversationId) as object),
    };
  };
  process.env.FAKE_TIMER = "3600";
  try {
    assert.deepEqual(await expiry(`u:${ALICE_UUID}`), { expiresIn: 3600, ms: 3_600_000 });
    assert.deepEqual(await expiry("g:R3JvdXA="), { expiresIn: 3600, ms: 3_600_000 });
  } finally {
    delete process.env.FAKE_TIMER;
  }
});

test("without an answer from signal-cli the timer of the chat's newest message is used", async () => {
  const { service, queue } = setup();
  queue([{ timestamp: 1000, dataMessage: { timestamp: 1000, message: "Hallo", expiresInSeconds: 60 } }]);
  await service.sync();
  process.env.FAKE_RPC_ERROR_METHOD = "listContacts";
  try {
    await service.send({ conversationId: `u:${ALICE_UUID}`, message: "hi" });
  } finally {
    delete process.env.FAKE_RPC_ERROR_METHOD;
  }
  const row = service.store.db.prepare("SELECT expires_in AS expiresIn FROM messages WHERE outgoing = 1").get() as {
    expiresIn: number;
  };
  assert.equal(row.expiresIn, 60);
});

test("envelopes that can't be stored are kept for retries, then set aside", async () => {
  const { service, dir } = setup();
  const spool = join(dir, "data", "spool", "_4900000000");
  mkdirSync(spool, { recursive: true });
  const good = {
    envelope: { sourceUuid: ALICE_UUID, timestamp: 1000, dataMessage: { timestamp: 1000, message: "ok" } },
  };
  // No sender: storing it throws, like a database error would.
  const bad = { envelope: { timestamp: 2000, dataMessage: { timestamp: 2000, message: "broken" } } };
  writeFileSync(join(spool, "receive-1.jsonl"), JSON.stringify(good) + "\n" + JSON.stringify(bad) + "\n");

  await assert.rejects(service.sync(), /1 received message could not be stored .*retried/);
  assert.equal(service.health().unread, 1);
  assert.match(service.health().lastSyncError ?? "", /could not be stored/);
  assert.deepEqual(readdirSync(spool).sort(), ["receive-1.try1.jsonl"]);
  assert.deepEqual(readFileSync(join(spool, "receive-1.try1.jsonl"), "utf8"), JSON.stringify(bad) + "\n");

  for (let i = 2; i <= 5; i++) await assert.rejects(service.sync());
  assert.deepEqual(readdirSync(spool), ["failed"]);
  assert.deepEqual(readdirSync(join(spool, "failed")), ["receive-1.jsonl"]);
  await service.sync();
  assert.equal(service.health().ok, true);
});

test("a spool file is left alone while the receive writing it runs", async () => {
  const { service, dir } = setup();
  const spool = join(dir, "data", "spool", "_4900000000");
  mkdirSync(spool, { recursive: true });
  const line = JSON.stringify({
    envelope: { sourceUuid: ALICE_UUID, timestamp: 1000, dataMessage: { timestamp: 1000, message: "late" } },
  });
  writeFileSync(join(spool, "receive-1.jsonl"), line + "\n");
  const writer = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60_000)"]);
  try {
    writeFileSync(join(spool, "receive-1.jsonl.pid"), String(writer.pid));
    await service.sync();
    assert.equal(service.health().unread, 0);
    assert.ok(existsSync(join(spool, "receive-1.jsonl")));
  } finally {
    writer.kill("SIGKILL");
    await once(writer, "exit");
  }
  await service.sync();
  assert.equal(service.health().unread, 1);
  assert.deepEqual(readdirSync(spool), []);
});

test("a sync never removes a lock it no longer owns", async () => {
  const { service, dir } = setup();
  const lock = join(dir, "data", "sync.lock");
  const running = service.sync(); // takes the lock synchronously, then waits for signal-cli
  writeFileSync(join(lock, "token"), "someone-else"); // another process took it over meanwhile
  await running;
  assert.ok(existsSync(lock));
  assert.equal(readFileSync(join(lock, "token"), "utf8"), "someone-else");
});

test("only one process at a time takes over a stale lock", async () => {
  const { service, dir } = setup();
  const lock = join(dir, "data", "sync.lock");
  mkdirSync(lock);
  age(lock, 20_000);
  mkdirSync(`${lock}.takeover`); // another process is taking it over right now
  assert.equal((await service.sync()).ran, false);
  assert.ok(existsSync(lock));
  age(`${lock}.takeover`, 60_000); // …and died doing so
  assert.equal((await service.sync()).ran, false); // clears the dead guard
  assert.equal((await service.sync()).ran, true);
});

test("each account has its own spool, and removeLocalData clears store, spool and lock", async () => {
  const { service, dir } = setup();
  const other = join(dir, "data", "spool", "_4911111111");
  mkdirSync(other, { recursive: true });
  const line = JSON.stringify({
    envelope: { sourceUuid: ALICE_UUID, timestamp: 1000, dataMessage: { timestamp: 1000, message: "not yours" } },
  });
  writeFileSync(join(other, "receive-1.jsonl"), line + "\n");
  await service.sync();
  assert.equal(service.health().unread, 0);
  assert.ok(existsSync(join(other, "receive-1.jsonl")));

  service.close();
  mkdirSync(join(dir, "data", "sync.lock"));
  removeLocalData(join(dir, "data"));
  assert.deepEqual(readdirSync(join(dir, "data")), []);
});
