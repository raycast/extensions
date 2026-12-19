import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  appendSentMessage,
  loadSentMessages,
  MAX_SENT_MESSAGES,
  parseSentMessages,
  SENT_MESSAGES_KEY,
  trackReceipt,
  updateSentMessage,
} from "../src/lib/history";
import type { SentMessage } from "../src/lib/types";
import { memoryStore } from "./helpers";

function message(overrides: Partial<SentMessage> = {}): SentMessage {
  return {
    agentId: "agent-ada",
    agentName: "Ada",
    deliveryId: "delivery-1",
    text: "Hello",
    sentAt: "2026-12-18T16:00:00.000Z",
    answer: null,
    error: null,
    status: "queued",
    ...overrides,
  };
}

describe("local history", () => {
  it("stores a sent message and reloads it newest first", async () => {
    const store = memoryStore();
    await appendSentMessage(store, message());
    await appendSentMessage(
      store,
      message({ deliveryId: "delivery-2", text: "Second", sentAt: "2026-12-18T17:00:00.000Z" })
    );

    const loaded = await loadSentMessages(store);
    assert.equal(store.key(), SENT_MESSAGES_KEY);
    assert.deepEqual(
      loaded.map((item) => item.deliveryId),
      ["delivery-2", "delivery-1"]
    );
    assert.equal(loaded[0].text, "Second");
  });

  it("drops a token field and keeps only the message record", () => {
    const parsed = parseSentMessages(
      JSON.stringify([
        { ...message(), token: "local-test-token-value", authorization: "Bearer local-test-token-value" },
      ])
    );
    assert.equal(parsed.length, 1);
    assert.equal(JSON.stringify(parsed).includes("local-test-token-value"), false);
    assert.equal("token" in parsed[0], false);
  });

  it("returns an empty list for corrupt storage", () => {
    assert.deepEqual(parseSentMessages("not-json"), []);
    assert.deepEqual(parseSentMessages(JSON.stringify({ token: "local-test-token-value" })), []);
  });

  it("updates the delivery status and answer", async () => {
    const store = memoryStore();
    await appendSentMessage(store, message());
    await updateSentMessage(store, "delivery-1", {
      status: "completed",
      answer: "The tests pass.",
      error: null,
    });
    const loaded = await loadSentMessages(store);
    assert.equal(loaded[0].status, "completed");
    assert.equal(loaded[0].answer, "The tests pass.");
  });

  it("keeps the newest messages when the history is over the cap", async () => {
    const store = memoryStore();
    for (let index = 0; index < MAX_SENT_MESSAGES + 5; index += 1) {
      await appendSentMessage(
        store,
        message({
          deliveryId: `delivery-${index}`,
          sentAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
        })
      );
    }
    const loaded = await loadSentMessages(store);
    assert.equal(loaded.length, MAX_SENT_MESSAGES);
    assert.equal(loaded[0].deliveryId, `delivery-${MAX_SENT_MESSAGES + 4}`);
    assert.equal(
      loaded.some((item) => item.deliveryId === "delivery-0"),
      false
    );
  });

  it("records the delivery from a 202 receipt", async () => {
    const store = memoryStore();
    const tracked = await trackReceipt(store, {
      agentId: "agent-ada",
      agentName: "Ada",
      text: "Hello",
      now: "2026-12-18T16:00:00.000Z",
      receipt: {
        messageId: "message-1",
        deliveries: [{ id: "delivery-9", recipientAgentId: "agent-ada", status: "queued", position: 0 }],
      },
    });
    assert.equal(tracked?.deliveryId, "delivery-9");
    assert.equal(tracked?.status, "queued");
    const snapshot = store.snapshot() ?? "";
    assert.equal(snapshot.includes("delivery-9"), true);
    assert.equal(snapshot.includes("token"), false);
  });
});
