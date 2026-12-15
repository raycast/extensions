// Ingest tests driven by the schema-checked fixtures in test/fixtures/envelopes.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Store } from "../src/signal/db.ts";
import { Ingester } from "../src/signal/ingest.ts";
import * as E from "./fixtures/envelopes.ts";

type Msg = {
  body: string | null;
  sticker: boolean;
  deleted: boolean;
  status: string | null;
  editedAt: number | null;
  sentAt: number;
  expiresAt: number | null;
  attachments: { path: string | null; contentType: string }[];
  reactions: { emoji: string; author: string }[];
  quote: { timestamp: number; text: string | null } | null;
  authorName: string;
};

function setup() {
  const store = new Store(":memory:", E.SELF.number, E.SELF.uuid);
  const ingester = new Ingester(store, "/data/signal-cli");
  const messages = (conv: string) => store.listMessages(conv, {}) as unknown as Msg[];
  return { store, ingester, messages };
}
const ALICE_CONV = `u:${E.ALICE.uuid}`;
const GROUP_CONV = `g:${E.GROUP.id}`;

test("photos are stored with their file path in signal-cli's attachment folder", () => {
  const { ingester, messages } = setup();
  assert.equal(ingester.handle(E.photo).newIncoming, ALICE_CONV);
  const [m] = messages(ALICE_CONV);
  assert.equal(m.body, null);
  assert.equal(m.attachments[0].path, "/data/signal-cli/attachments/kz9Hb2xqTj1c.jpg");
});

test("stickers and view-once messages are stored as visible messages", () => {
  const { ingester, messages } = setup();
  ingester.handle(E.sticker);
  ingester.handle(E.viewOnce);
  const [once, sticker] = messages(ALICE_CONV);
  assert.equal(sticker.sticker, true);
  assert.equal(once.sentAt, E.viewOnce.timestamp);
});

test("group messages, quote replies and mentions", () => {
  const { store, ingester, messages } = setup();
  ingester.handle(E.groupText);
  ingester.handle(E.groupQuoteReply);
  ingester.handle(E.groupMention);
  const [conv] = store.listConversations({});
  assert.equal(conv.id, GROUP_CONV);
  assert.equal(conv.name, E.GROUP.name);
  assert.equal(conv.unread, 3);
  const [mention, reply] = messages(GROUP_CONV);
  assert.equal(mention.body, `@${E.ALICE.number} can you check?`);
  assert.deepEqual(reply.quote && { t: reply.quote.timestamp, text: reply.quote.text }, { t: 2000, text: "Hi all" });
});

test("a group update without text stores no message but remembers the group", () => {
  const { store, ingester } = setup();
  assert.equal(ingester.handle(E.groupUpdate).newIncoming, undefined);
  assert.equal(store.listMessages(GROUP_CONV, {}).length, 0);
  assert.equal(store.unreadTotal(), 0);
});

test("adding and removing a reaction", () => {
  const { ingester, messages } = setup();
  ingester.handle(E.text);
  ingester.handle(E.reaction);
  assert.deepEqual(
    messages(ALICE_CONV)[0].reactions.map((r) => r.emoji),
    ["👍"],
  );
  ingester.handle(E.reactionRemoved);
  assert.deepEqual(messages(ALICE_CONV)[0].reactions, []);
});

test("reactions, edits, deletes and receipts for unknown messages are ignored", () => {
  const { store, ingester } = setup();
  for (const env of [E.reactionToUnknown, E.editOfUnknown, E.remoteDelete, E.receiptForUnknown]) {
    assert.doesNotThrow(() => ingester.handle(env));
  }
  assert.equal(store.unreadTotal(), 0);
  assert.equal(store.listConversations({}).length, 0);
});

test("edits replace the text and mark the message edited", () => {
  const { ingester, messages } = setup();
  ingester.handle(E.text);
  ingester.handle(E.edit);
  const [m] = messages(ALICE_CONV);
  assert.equal(m.body, "Hallo, edited");
  assert.ok(m.editedAt);
});

test("a remote delete hides the message", () => {
  const { ingester, messages, store } = setup();
  ingester.handle(E.photo);
  ingester.handle(E.remoteDelete);
  assert.equal(messages(ALICE_CONV)[0].deleted, true);
  assert.equal(store.unreadTotal(), 0);
});

test("disappearing messages get an expiry once read", () => {
  const { ingester, messages, store } = setup();
  ingester.handle(E.expiring);
  assert.equal(messages(ALICE_CONV)[0].expiresAt, null);
  store.markConversationRead(ALICE_CONV);
  assert.ok((messages(ALICE_CONV)[0].expiresAt ?? 0) > Date.now());
});

test("sync: sent messages are outgoing, read sync clears the count", () => {
  const { ingester, messages, store } = setup();
  ingester.handle(E.text);
  ingester.handle(E.syncSent);
  const [sent] = messages(ALICE_CONV);
  assert.equal(sent.body, "Sent from my phone");
  assert.equal(sent.status, "sent");
  assert.equal(store.unreadTotal(), 1);
  ingester.handle(E.syncRead);
  assert.equal(store.unreadTotal(), 0);
});

test("receipts upgrade the status and a late delivery receipt doesn't downgrade it", () => {
  const { ingester, messages } = setup();
  ingester.handle(E.syncSent);
  ingester.handle(E.deliveryReceipt);
  assert.equal(messages(ALICE_CONV)[0].status, "delivered");
  ingester.handle(E.readReceipt);
  ingester.handle(E.lateDeliveryReceipt);
  assert.equal(messages(ALICE_CONV)[0].status, "read");
});

test("typing, calls and stories are ignored", () => {
  const { ingester, store } = setup();
  for (const env of [E.typing, E.call, E.story]) assert.equal(ingester.handle(env).changed, false);
  assert.equal(store.listConversations({}).length, 0);
});

test("the same envelope twice is stored once", () => {
  const { ingester, messages } = setup();
  assert.equal(ingester.handle(E.text).newIncoming, ALICE_CONV);
  assert.equal(ingester.handle(E.text).newIncoming, undefined);
  assert.equal(messages(ALICE_CONV).length, 1);
});
