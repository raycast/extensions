import assert from "node:assert/strict";
import { test } from "node:test";
import { Store } from "../src/signal/db.ts";
import { Ingester, renderMentions, type JsonEnvelope } from "../src/signal/ingest.ts";

const SELF = { number: "+4900000000", uuid: "00000000-0000-4000-8000-000000000000" };
const ALICE = { number: "+4911111111", uuid: "11111111-1111-4111-8111-111111111111" };
const BOB = { number: "+4922222222", uuid: "22222222-2222-4222-8222-222222222222" };
const GROUP = "Pmpi+EfPWmsxiomLe9Nx2XF9HOE483p6iKiFj65iMwI=";

function setup() {
  const store = new Store(":memory:", SELF.number, SELF.uuid);
  const ingester = new Ingester(store, "/data/signal-cli");
  return { store, ingester };
}

function fromAlice(extra: Partial<JsonEnvelope>): JsonEnvelope {
  return {
    sourceNumber: ALICE.number,
    sourceUuid: ALICE.uuid,
    sourceName: "Alice",
    sourceDevice: 1,
    timestamp: 1000,
    ...extra,
  };
}

test("incoming direct message creates an unread conversation", () => {
  const { store, ingester } = setup();
  const res = ingester.handle(
    fromAlice({
      dataMessage: {
        timestamp: 1000,
        message: "hi",
        attachments: [{ contentType: "image/jpeg", id: "abc.jpg", filename: "x.jpg", size: 10 }],
      },
    }),
  );
  assert.equal(res.newIncoming, `u:${ALICE.uuid}`);
  const [conv] = store.listConversations({});
  assert.equal(conv.name, "Alice");
  assert.equal(conv.unread, 1);
  assert.equal(conv.lastBody, "hi");
  const [msg] = store.listMessages(conv.id as string, {}) as unknown as { attachments: { path: string }[] }[];
  assert.equal(msg.attachments[0].path, "/data/signal-cli/attachments/abc.jpg");
  // Duplicate delivery is ignored.
  assert.equal(ingester.handle(fromAlice({ dataMessage: { timestamp: 1000, message: "hi" } })).newIncoming, undefined);
});

test("read sync marks this and earlier messages read", () => {
  const { store, ingester } = setup();
  ingester.handle(fromAlice({ timestamp: 1000, dataMessage: { timestamp: 1000, message: "one" } }));
  ingester.handle(fromAlice({ timestamp: 2000, dataMessage: { timestamp: 2000, message: "two" } }));
  ingester.handle(fromAlice({ timestamp: 3000, dataMessage: { timestamp: 3000, message: "three" } }));
  ingester.handle({
    sourceNumber: SELF.number,
    sourceUuid: SELF.uuid,
    timestamp: 4000,
    syncMessage: { readMessages: [{ senderUuid: ALICE.uuid, senderNumber: ALICE.number, timestamp: 2000 }] },
  });
  assert.equal(store.listConversations({})[0].unread, 1);
  assert.equal(store.unreadTotal(), 1);
});

test("sent sync message is stored as outgoing in the group", () => {
  const { store, ingester } = setup();
  ingester.handle({
    sourceNumber: SELF.number,
    sourceUuid: SELF.uuid,
    timestamp: 5000,
    syncMessage: {
      sentMessage: { timestamp: 5000, message: "hello group", groupInfo: { groupId: GROUP, groupName: "Friends" } },
    },
  });
  const [conv] = store.listConversations({});
  assert.equal(conv.id, `g:${GROUP}`);
  assert.equal(conv.name, "Friends");
  assert.equal(conv.unread, 0);
  assert.equal(conv.lastAuthor, "You");
});

test("reactions, edits and remote deletes apply to stored messages", () => {
  const { store, ingester } = setup();
  ingester.handle(fromAlice({ dataMessage: { timestamp: 1000, message: "typo" } }));
  ingester.handle({
    sourceNumber: BOB.number,
    sourceUuid: BOB.uuid,
    sourceName: "Bob",
    timestamp: 1100,
    dataMessage: {
      timestamp: 1100,
      reaction: {
        emoji: "👍",
        targetAuthorUuid: ALICE.uuid,
        targetAuthorNumber: ALICE.number,
        targetSentTimestamp: 1000,
        isRemove: false,
      },
    },
  });
  ingester.handle(
    fromAlice({
      timestamp: 1200,
      editMessage: { targetSentTimestamp: 1000, dataMessage: { timestamp: 1200, message: "fixed" } },
    }),
  );
  let [msg] = store.listMessages(`u:${ALICE.uuid}`, {}) as unknown as {
    body: string;
    reactions: { emoji: string; author: string }[];
    editedAt: number;
  }[];
  assert.equal(msg.body, "fixed");
  assert.ok(msg.editedAt);
  assert.deepEqual(msg.reactions, [{ emoji: "👍", author: "Bob" }]);

  ingester.handle(
    fromAlice({ timestamp: 1300, dataMessage: { timestamp: 1300, remoteDelete: { targetTimestamp: 1000 } } }),
  );
  [msg] = store.listMessages(`u:${ALICE.uuid}`, {}) as unknown as (typeof msg)[];
  assert.equal(msg.body, null);
  assert.deepEqual(msg.reactions, []);
});

test("delivery and read receipts upgrade outgoing status", () => {
  const { store, ingester } = setup();
  ingester.handle({
    sourceNumber: SELF.number,
    sourceUuid: SELF.uuid,
    timestamp: 7000,
    syncMessage: {
      sentMessage: { timestamp: 7000, message: "x", destinationUuid: ALICE.uuid, destinationNumber: ALICE.number },
    },
  });
  ingester.handle(
    fromAlice({
      timestamp: 7100,
      receiptMessage: { isDelivery: false, isRead: true, isViewed: false, timestamps: [7000] },
    }),
  );
  ingester.handle(
    fromAlice({
      timestamp: 7200,
      receiptMessage: { isDelivery: true, isRead: false, isViewed: false, timestamps: [7000] },
    }),
  );
  const [msg] = store.listMessages(`u:${ALICE.uuid}`, {});
  assert.equal(msg.status, "read");
});

test("note to self is named and not unread", () => {
  const { store, ingester } = setup();
  ingester.handle({
    sourceNumber: SELF.number,
    sourceUuid: SELF.uuid,
    timestamp: 8000,
    syncMessage: {
      sentMessage: { timestamp: 8000, message: "memo", destinationUuid: SELF.uuid, destinationNumber: SELF.number },
    },
  });
  const [conv] = store.listConversations({});
  assert.equal(conv.name, "Note to Self");
  assert.equal(conv.unread, 0);
});

test("disappearing messages expire after being read", () => {
  const { store, ingester } = setup();
  ingester.handle(fromAlice({ dataMessage: { timestamp: 1000, message: "secret", expiresInSeconds: 1 } }));
  assert.equal(store.purgeExpired(), 0); // timer only starts on read
  store.markConversationRead(`u:${ALICE.uuid}`);
  store.db.prepare("UPDATE messages SET expires_at = 1").run();
  assert.equal(store.purgeExpired(), 1);
});

test("mentions are rendered as @name", () => {
  assert.equal(
    renderMentions("hi ￼, look", [{ name: "Bob", number: BOB.number, uuid: BOB.uuid, start: 3, length: 1 }]),
    "hi @Bob, look",
  );
});

test("unread messages are listed across conversations, oldest first", () => {
  const { store, ingester } = setup();
  ingester.handle(fromAlice({ timestamp: 2000, dataMessage: { timestamp: 2000, message: "later" } }));
  ingester.handle({
    sourceNumber: BOB.number,
    sourceUuid: BOB.uuid,
    sourceName: "Bob",
    timestamp: 1000,
    dataMessage: { timestamp: 1000, message: "in group", groupInfo: { groupId: GROUP, groupName: "Friends" } },
  });
  ingester.handle({
    sourceNumber: SELF.number,
    sourceUuid: SELF.uuid,
    timestamp: 3000,
    syncMessage: { sentMessage: { timestamp: 3000, message: "mine", destinationUuid: ALICE.uuid } },
  });
  const unread = store.listUnreadMessages() as unknown as {
    body: string;
    conversationId: string;
    authorName: string;
  }[];
  assert.deepEqual(
    unread.map((m) => [m.body, m.conversationId, m.authorName]),
    [
      ["in group", `g:${GROUP}`, "Bob"],
      ["later", `u:${ALICE.uuid}`, "Alice"],
    ],
  );
  store.markConversationRead(`g:${GROUP}`);
  assert.equal(store.listUnreadMessages().length, 1);
});
