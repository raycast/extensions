import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Store } from "../src/signal/db.ts";
import { Ingester, type JsonEnvelope } from "../src/signal/ingest.ts";
import * as E from "./fixtures/envelopes.ts";

const dir = mkdtempSync(join(tmpdir(), "signal-db-"));
after(() => rmSync(dir, { recursive: true, force: true }));

function setup() {
  const store = new Store(":memory:", E.SELF.number, E.SELF.uuid);
  const ingester = new Ingester(store, "/data/signal-cli");
  return { store, ingester };
}

/** A text message from Alice at time t. */
const fromAlice = (t: number, message = `m${t}`): JsonEnvelope => ({
  ...E.text,
  timestamp: t,
  dataMessage: { timestamp: t, message },
});

test("conversations: newest first, unread-only filter and limit", () => {
  const { store, ingester } = setup();
  ingester.handle(E.groupText); // group at 2000
  ingester.handle(E.syncSent); // Alice at 5000, outgoing, nothing unread
  assert.deepEqual(
    store.listConversations({}).map((c) => c.id),
    [`u:${E.ALICE.uuid}`, `g:${E.GROUP.id}`],
  );
  assert.deepEqual(
    store.listConversations({ unreadOnly: true }).map((c) => c.id),
    [`g:${E.GROUP.id}`],
  );
  assert.equal(store.listConversations({ limit: 1 }).length, 1);
});

test("messages page backwards with before and limit", () => {
  const { store, ingester } = setup();
  for (let t = 1; t <= 10; t++) ingester.handle(fromAlice(t));
  const conv = `u:${E.ALICE.uuid}`;
  const page1 = store.listMessages(conv, { limit: 4 }).map((m) => m.sentAt);
  assert.deepEqual(page1, [10, 9, 8, 7]);
  const page2 = store.listMessages(conv, { before: 7, limit: 4 }).map((m) => m.sentAt);
  assert.deepEqual(page2, [6, 5, 4, 3]);
});

test("unread messages across chats, oldest first; marking read returns what was marked", () => {
  const { store, ingester } = setup();
  ingester.handle(fromAlice(3000));
  ingester.handle(E.groupText);
  ingester.handle(fromAlice(1000));
  assert.deepEqual(
    store.listUnreadMessages().map((m) => m.sentAt),
    [1000, 2000, 3000],
  );
  const marked = store.markConversationRead(`u:${E.ALICE.uuid}`);
  assert.deepEqual(marked.map((m) => m.sentAt).sort(), [1000, 3000]);
  assert.equal(store.unreadTotal(), 1);
  assert.deepEqual(store.markConversationRead(`u:${E.ALICE.uuid}`), []);
});

test("purgeOlderThan deletes old messages and their reactions, keeps the conversation", () => {
  const { store, ingester } = setup();
  ingester.handle(E.text); // 1000
  ingester.handle(E.reaction); // on 1000
  ingester.handle(fromAlice(9000));
  assert.equal(store.purgeOlderThan(5000), 1);
  const conv = `u:${E.ALICE.uuid}`;
  const rest = store.listMessages(conv, {}) as unknown as { sentAt: number; reactions: unknown[] }[];
  assert.deepEqual(
    rest.map((m) => m.sentAt),
    [9000],
  );
  assert.equal(store.listConversations({}).length, 1);
});

test("purgeExpired deletes only expired messages", () => {
  const { store, ingester } = setup();
  ingester.handle({ ...E.expiring, timestamp: 1, dataMessage: { timestamp: 1, message: "x", expiresInSeconds: 1 } });
  ingester.handle(E.text);
  store.markConversationRead(`u:${E.ALICE.uuid}`);
  assert.equal(store.purgeExpired(), 0); // expires a second after reading
  const realNow = Date.now;
  Date.now = () => realNow() + 5000;
  try {
    assert.equal(store.purgeExpired(), 1);
  } finally {
    Date.now = realNow;
  }
});

test("recipients: contacts, Note to Self and groups we're a member of, recent first", () => {
  const { store, ingester } = setup();
  store.replaceContacts([
    {
      key: E.ALICE.uuid,
      uuid: E.ALICE.uuid,
      number: E.ALICE.number,
      username: null,
      name: "Alice Example",
      isContact: true,
    },
    { key: E.BOB.uuid, uuid: E.BOB.uuid, number: E.BOB.number, username: null, name: "Bob", isContact: false },
    { key: E.SELF.uuid, uuid: E.SELF.uuid, number: E.SELF.number, username: null, name: "Me", isContact: false },
  ]);
  store.replaceGroups([
    { id: E.GROUP.id, name: E.GROUP.name, isMember: true, members: [] },
    { id: "left", name: "Old group", isMember: false, members: [] },
  ]);
  ingester.handle(E.groupText);
  const names = store.listRecipients().map((r) => r.name);
  assert.equal(names[0], E.GROUP.name); // has the most recent message
  assert.ok(names.includes("Alice Example"));
  assert.ok(names.includes("Note to Self"));
  assert.ok(!names.includes("Bob"), "non-contacts without a chat are not offered");
  assert.ok(!names.includes("Old group"));
});

test("contact names from a refresh win over names seen on envelopes", () => {
  const { store, ingester } = setup();
  ingester.handle(E.text); // sourceName "Alice"
  store.replaceContacts([
    {
      key: E.ALICE.uuid,
      uuid: E.ALICE.uuid,
      number: E.ALICE.number,
      username: null,
      name: "Alice Example",
      isContact: true,
    },
  ]);
  assert.equal(store.listConversations({})[0].name, "Alice Example");
});

test("meta values and the store survive reopening the file", () => {
  const path = join(dir, "signal.db");
  const a = new Store(path, E.SELF.number, E.SELF.uuid);
  a.setMeta("lastSyncAt", "123");
  new Ingester(a, "/x").handle(E.text);
  a.close();
  const b = new Store(path, E.SELF.number, E.SELF.uuid);
  assert.equal(b.getMeta("lastSyncAt"), "123");
  assert.equal(b.getMeta("missing"), undefined);
  assert.equal(b.unreadTotal(), 1);
  b.close();
});

test("purges and remote deletes remove downloaded files, never files from elsewhere", () => {
  const signalDir = join(dir, "purge-files");
  const downloads = join(signalDir, "attachments");
  mkdirSync(downloads, { recursive: true });
  const store = new Store(":memory:", E.SELF.number, E.SELF.uuid, downloads);
  const ingester = new Ingester(store, signalDir);
  const file = (name: string) => {
    writeFileSync(join(downloads, name), "x");
    return { contentType: "image/jpeg", id: name, filename: `${name}.jpg`, size: 1 };
  };
  const withFile = (t: number, name: string): JsonEnvelope => ({
    ...E.text,
    timestamp: t,
    dataMessage: { timestamp: t, message: `m${t}`, attachments: [file(name)] },
  });
  ingester.handle(withFile(1000, "old"));
  ingester.handle(withFile(9000, "deleted"));
  ingester.handle(withFile(9500, "kept"));
  // A file attached when sending lives outside the download folder and must survive.
  const mine = join(dir, "purge-files-mine.pdf");
  writeFileSync(mine, "x");
  store.upsertConversation({ id: "u:x", type: "direct", peerUuid: "x" });
  store.insertMessage({
    conversationId: "u:x",
    authorUuid: E.SELF.uuid,
    authorNumber: E.SELF.number,
    sentAt: 500,
    outgoing: true,
    body: null,
    quote: null,
    attachments: [
      {
        id: null,
        contentType: "application/pdf",
        filename: "mine.pdf",
        size: 1,
        width: null,
        height: null,
        caption: null,
        path: mine,
      },
    ],
    sticker: false,
    expiresIn: 0,
    read: true,
  });

  assert.equal(store.purgeOlderThan(5000), 2);
  ingester.handle({
    ...E.text,
    timestamp: 9900,
    dataMessage: { timestamp: 9900, remoteDelete: { targetTimestamp: 9000 } },
  });
  assert.deepEqual(readdirSync(downloads), ["kept"]);
  assert.ok(existsSync(mine));
});
