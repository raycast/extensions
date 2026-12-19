import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runAgentSend } from "../src/lib/send-message-flow";
import type { OpenBotClient } from "../src/lib/client";
import { memoryStore } from "./helpers";
import type { Delivery, MessageReceipt, OpenBotIssue } from "../src/lib/types";

const ada = { id: "agent-ada", name: "Ada" };

function sendingClient(options: {
  sendIssue?: OpenBotIssue;
  receipt?: MessageReceipt;
  delivery?: Delivery | OpenBotIssue;
  throwOnDelivery?: boolean;
}) {
  const posts: { agentId: string; text: string; clientMessageId: string }[] = [];
  let deliveries = 0;
  const client: OpenBotClient = {
    listAgents: async () => {
      throw new Error("quick-message selection is not used");
    },
    pending: async () => {
      throw new Error("pending is not used");
    },
    sendMessage: async (agentId, text, clientMessageId) => {
      posts.push({ agentId, text, clientMessageId });
      if (options.sendIssue) return { ok: false, issue: options.sendIssue };
      return {
        ok: true,
        value: options.receipt ?? {
          messageId: "message-1",
          deliveries: [{ id: "delivery-1", recipientAgentId: agentId, status: "queued", position: 1 }],
        },
      };
    },
    delivery: async () => {
      deliveries += 1;
      if (options.throwOnDelivery) throw new Error("delivery failed");
      if (typeof options.delivery === "string") return { ok: false, issue: options.delivery };
      return {
        ok: true as const,
        value: options.delivery ?? {
          id: "delivery-1",
          status: "completed",
          error: null,
          answer: "Done",
        },
      };
    },
  };
  return {
    client,
    posts,
    deliveryCalls: () => deliveries,
  };
}

async function run(options: {
  text?: string;
  waitForReply?: boolean;
  sendIssue?: OpenBotIssue;
  receipt?: MessageReceipt;
  delivery?: Delivery | OpenBotIssue;
  maxAttempts?: number;
  shouldContinue?: () => boolean;
}) {
  const transport = sendingClient(options);
  const store = memoryStore();
  const statuses: string[] = [];
  const result = await runAgentSend({
    agentId: ada.id,
    agentName: ada.name,
    text: options.text ?? "Ship the note",
    client: transport.client,
    waitForReply: options.waitForReply ?? false,
    store,
    createClientMessageId: () => "raycast-message-1",
    now: () => "2026-12-18T16:00:00.000Z",
    shouldContinue: options.shouldContinue,
    onStatus: (label) => {
      statuses.push(label);
    },
    poll: { intervalMs: 0, maxAttempts: options.maxAttempts ?? 2, sleep: async () => undefined },
  });
  return { result, posts: transport.posts, deliveryCalls: transport.deliveryCalls(), store, statuses };
}

describe("runAgentSend", () => {
  it("sends the trimmed text to the chosen agent and does not open a delivery poll", async () => {
    const sent = await run({ text: "  Ship the note  ", waitForReply: false });
    assert.deepEqual(sent.result, { type: "accepted", agentName: "Ada", tracked: true });
    assert.deepEqual(sent.posts, [{ agentId: "agent-ada", text: "Ship the note", clientMessageId: "raycast-message-1" }]);
    assert.equal(sent.deliveryCalls, 0);
    assert.equal(sent.store.snapshot()?.includes("Ship the note"), true);
    assert.equal(sent.store.snapshot()?.includes("token"), false);
  });

  it("sends nothing when the message is blank or OpenBot refuses it", async () => {
    const blank = await run({ text: "   " });
    assert.deepEqual(blank.result, { type: "issue", issue: "empty-message" });
    assert.equal(blank.posts.length, 0);
    assert.equal(blank.store.snapshot(), undefined);

    const refused = await run({ sendIssue: "rate-limited" });
    assert.deepEqual(refused.result, { type: "issue", issue: "rate-limited" });
    assert.equal(refused.posts.length, 1);
    assert.equal(refused.store.snapshot(), undefined);
    assert.equal(refused.deliveryCalls, 0);
  });

  it("returns the reply when waiting is on, and a pending status when the reply does not finish", async () => {
    const reply = await run({ waitForReply: true });
    assert.equal(reply.result.type, "reply");
    if (reply.result.type === "reply") {
      assert.equal(reply.result.agentName, "Ada");
      assert.equal(reply.result.text, "Ship the note");
      assert.equal(reply.result.delivery.answer, "Done");
    }
    assert.deepEqual(reply.statuses, ["Completed"]);
    assert.equal(reply.store.snapshot()?.includes("Done"), true);

    const pending = await run({
      waitForReply: true,
      maxAttempts: 1,
      delivery: { id: "delivery-1", status: "running", error: null, answer: null },
    });
    assert.deepEqual(pending.result, { type: "pending", agentName: "Ada", status: "running" });
  });

  it("does not poll when the receipt has no delivery to track", async () => {
    const untracked = await run({
      waitForReply: true,
      receipt: { messageId: "message-1", deliveries: [] },
    });
    assert.deepEqual(untracked.result, { type: "accepted", agentName: "Ada", tracked: false });
    assert.equal(untracked.deliveryCalls, 0);
  });
});
