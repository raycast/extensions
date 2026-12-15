import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chatEntries,
  isDelivered,
  pendingEntry,
  sentTimestamps,
  withoutDelivered,
  type Pending,
} from "../src/lib/pending.ts";
import { message } from "./helpers.ts";

const sending: Pending = { key: "a", conversationId: "u:alice", body: "on its way", createdAt: 10, state: "sending" };
const sent: Pending = { ...sending, key: "b", body: "sent", state: "sent", sentAt: 5000 };
const failed: Pending = { ...sending, key: "c", body: "failed", state: "failed", error: "offline" };

test("a sent placeholder is delivered once the store has a message with its timestamp", () => {
  const stored = sentTimestamps([
    message({ outgoing: true, sentAt: 5000 }),
    message({ outgoing: false, sentAt: 6000 }),
  ]);
  assert.deepEqual([...stored], [5000]);
  assert.equal(isDelivered(sent, stored), true);
  assert.equal(isDelivered(sending, stored), false);
  assert.equal(isDelivered({ ...sent, sentAt: 6000 }, stored), false); // incoming message with that timestamp
});

test("withoutDelivered keeps the same array when nothing changed (no re-render loop)", () => {
  const list = [sending, failed];
  assert.equal(withoutDelivered(list, new Set([5000])), list);
  assert.deepEqual(withoutDelivered([sending, sent], new Set([5000])), [sending]);
});

test("regression: the real message replaces its placeholder instead of showing twice", () => {
  const stored = [message({ outgoing: true, sentAt: 5000, body: "sent", authorName: "You" })];
  const entries = chatEntries("u:alice", stored, [sent, sending]);
  assert.deepEqual(
    entries.map((e) => [e.body, e.status]),
    [
      ["sent", null],
      ["on its way", "sending"],
    ],
  );
});

test("chatEntries orders stored messages oldest first and only shows this chat's placeholders", () => {
  const newestFirst = [
    message({ sentAt: 3, body: "c" }),
    message({ sentAt: 2, body: "b" }),
    message({ sentAt: 1, body: "a" }),
  ];
  const other = { ...sending, conversationId: "g:group" };
  assert.deepEqual(
    chatEntries("u:alice", newestFirst, [other, failed]).map((e) => e.body),
    ["a", "b", "c", "failed"],
  );
});

test("pendingEntry shows failures and the quoted message", () => {
  const quote = message({ authorName: "Bob", body: "question?" });
  const e = pendingEntry({ ...failed, quote });
  assert.equal(e.status, "failed");
  assert.equal(e.error, "offline");
  assert.deepEqual(e.quote, { author: "Bob", text: "question?" });
  assert.equal(e.author, "You");
});
