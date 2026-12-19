import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createClientMessageId, createOpenBotClient, isAllowedRoute, scrubSecret } from "../src/lib/client";
import type { AutomationReadResult } from "../src/lib/types";
import { credentials, mockFetch, TOKEN } from "./helpers";

const receipt = {
  messageId: "message-1",
  deliveries: [{ id: "delivery-1", recipientAgentId: "agent-1", status: "queued", position: 1 }],
};

describe("createClientMessageId", () => {
  it("creates a unique id within the API limit", () => {
    const ids = new Set(Array.from({ length: 5 }, () => createClientMessageId()));
    assert.equal(ids.size, 5);
    for (const id of ids) {
      assert.equal(id.length >= 1 && id.length <= 128, true);
    }
  });
});

describe("isAllowedRoute", () => {
  it("allows only the v1 read, send, and delivery routes", () => {
    assert.equal(isAllowedRoute("GET", "/v1/agents"), true);
    assert.equal(isAllowedRoute("GET", "/v1/agents/agent-1/pending"), true);
    assert.equal(isAllowedRoute("POST", "/v1/agents/agent-1/messages"), true);
    assert.equal(isAllowedRoute("GET", "/v1/agents/agent-1/deliveries/delivery-1"), true);

    for (const route of [
      ["POST", "/v1/agents/agent-1/settings"],
      ["POST", "/v1/agents/agent-1/profile"],
      ["POST", "/v1/agents/agent-1/instructions"],
      ["GET", "/v1/agents/agent-1/instructions"],
      ["POST", "/v1/agents/agent-1/routines"],
      ["POST", "/v1/agents/agent-1/routines/routine-1/run"],
      ["POST", "/v1/agents/agent-1/routines/routine-1"],
      ["POST", "/v1/agents/agent-1/routines/routine-1/delete"],
      ["POST", "/v1/agents/agent-1/prompts/request-1/answer"],
      ["POST", "/v1/agents/agent-1/approvals/request-1/respond"],
      ["POST", "/v1/agents/agent-1/agents"],
      ["POST", "/v1/agents/agent-1/context/clear"],
    ] as const) {
      assert.equal(isAllowedRoute(route[0], route[1]), false, route[1]);
    }
  });
});

describe("OpenBot HTTP client", () => {
  it("retries a 401 once with a freshly read token and accepts 202", async () => {
    const tokens = ["old-token-value-1111", "new-token-value-2222"];
    let reads = 0;
    const { fetchImpl, calls } = mockFetch((_url, init, call) => {
      const authorization = init.headers.Authorization;
      if (call === 1) {
        assert.equal(authorization, "Bearer old-token-value-1111");
        return { status: 401 };
      }
      assert.equal(authorization, "Bearer new-token-value-2222");
      return { status: 202, body: receipt };
    });

    const client = createOpenBotClient({
      readCredentials: () => {
        const token = tokens[Math.min(reads, tokens.length - 1)];
        reads += 1;
        return { ok: true, baseUrl: "http://127.0.0.1:4317", token };
      },
      fetchImpl,
    });

    const result = await client.sendMessage("agent-1", "Hello", "raycast-message-1");
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.value.messageId, "message-1");
    assert.equal(reads, 2);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, "http://127.0.0.1:4317/v1/agents/agent-1/messages");
    assert.equal(calls[1].init.body, JSON.stringify({ text: "Hello", clientMessageId: "raycast-message-1" }));
    assert.equal(calls[0].init.headers.Origin, undefined);
    assert.equal(JSON.stringify(result).includes("old-token-value-1111"), false);
    assert.equal(JSON.stringify(result).includes("new-token-value-2222"), false);
  });

  it("stops after the second 401", async () => {
    let reads = 0;
    const { fetchImpl, calls } = mockFetch(() => ({ status: 401, body: { token: TOKEN } }));
    const client = createOpenBotClient({
      readCredentials: () => {
        reads += 1;
        return { ok: true, baseUrl: "http://127.0.0.1:4317", token: TOKEN };
      },
      fetchImpl,
    });

    const result = await client.listAgents();
    assert.deepEqual(result, { ok: false, issue: "unauthorized" });
    assert.equal(reads, 2);
    assert.equal(calls.length, 2);
    assert.equal(JSON.stringify(result).includes(TOKEN), false);
  });

  it("maps 413 and 429 without exposing the response body", async () => {
    for (const [status, issue] of [
      [413, "payload-too-large"],
      [429, "rate-limited"],
    ] as const) {
      const { fetchImpl } = mockFetch(() => ({ status, body: { token: TOKEN, error: "nope" } }));
      const client = createOpenBotClient({ readCredentials: credentials(), fetchImpl });
      const result = await client.sendMessage("agent-1", "Hello", "raycast-message-1");
      assert.deepEqual(result, { ok: false, issue });
      assert.equal(JSON.stringify(result).includes(TOKEN), false);
    }
  });

  it("does not send a body larger than 32 KiB", async () => {
    const { fetchImpl, calls } = mockFetch(() => ({ status: 202, body: receipt }));
    const client = createOpenBotClient({ readCredentials: credentials(), fetchImpl });
    const result = await client.sendMessage("agent-1", "a".repeat(33 * 1024), "raycast-message-1");
    assert.deepEqual(result, { ok: false, issue: "payload-too-large" });
    assert.equal(calls.length, 0);
  });

  it("parses a 202 receipt and scrubs the token from a delivery answer", async () => {
    const { fetchImpl, calls } = mockFetch((url) => {
      if (url.endsWith("/messages")) return { status: 202, body: receipt };
      return {
        status: 200,
        body: { id: "delivery-1", status: "completed", error: null, answer: `token ${TOKEN} Bearer ${TOKEN}` },
      };
    });
    const client = createOpenBotClient({ readCredentials: credentials(), fetchImpl });
    const sent = await client.sendMessage("agent-1", "Hello", "raycast-message-1");
    assert.equal(sent.ok, true);
    const delivery = await client.delivery("agent-1", "delivery-1");
    assert.equal(delivery.ok, true);
    if (delivery.ok) {
      assert.equal(delivery.value.answer, "token [redacted] Bearer [redacted]");
      assert.equal(delivery.value.status, "completed");
    }
    assert.equal(calls[1].url, "http://127.0.0.1:4317/v1/agents/agent-1/deliveries/delivery-1");
    assert.equal(JSON.stringify(delivery).includes(TOKEN), false);
  });

  it("maps connection failures and does not follow a refused host", async () => {
    const offline = mockFetch(() => ({ error: true }));
    const client = createOpenBotClient({ readCredentials: credentials(), fetchImpl: offline.fetchImpl });
    assert.deepEqual(await client.listAgents(), { ok: false, issue: "connection-failed" });

    let reads = 0;
    const blocked = createOpenBotClient({
      readCredentials: (): AutomationReadResult => {
        reads += 1;
        return { ok: false, issue: "unsafe-url" };
      },
      fetchImpl: offline.fetchImpl,
    });
    assert.deepEqual(await blocked.listAgents(), { ok: false, issue: "unsafe-url" });
    assert.equal(reads, 1);
    assert.equal(offline.calls.length, 1);
  });

  it("scrubs bearer secrets", () => {
    assert.equal(scrubSecret("see Bearer local-test-token-value", "another-secret-value"), "see Bearer [redacted]");
  });
});
