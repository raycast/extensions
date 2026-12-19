import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PrometheeError } from "./errors";
import type { FetchLike } from "./http";
import { McpClient, parseSsePayload } from "./mcp";

describe("MCP client", () => {
  it("initializes a session and calls a tool with the bearer token", async () => {
    const calls: { method?: string; authorization?: string; session?: string }[] = [];
    const fetchImpl: FetchLike = async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { method?: string; id?: number; params?: { name?: string } };
      const headers = new Headers(init?.headers);
      calls.push({
        method: body.method,
        authorization: headers.get("authorization") ?? undefined,
        session: headers.get("mcp-session-id") ?? undefined,
      });
      if (body.method === "initialize") {
        return Response.json(
          { jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18" } },
          { headers: { "mcp-session-id": "session-1", "content-type": "application/json" } }
        );
      }
      if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
      assert.equal(body.params?.name, "list_tasks");
      return Response.json({
        jsonrpc: "2.0",
        id: body.id,
        result: { structuredContent: { tasks: [{ id: "t1", text: "Ship", completed: false }] } },
      });
    };
    const client = new McpClient({ fetch: fetchImpl, getAccessToken: async () => "token-1" });
    const parsed = await client.callTool("list_tasks", { status: "open" });
    assert.equal(parsed.ok, true);
    assert.equal(calls[0]?.authorization, "Bearer token-1");
    assert.equal(calls.at(-1)?.session, "session-1");
  });

  it("reads a server-sent event response", () => {
    const payload = parseSsePayload(
      'event: message\ndata: {"jsonrpc":"2.0","id":4,"result":{"structuredContent":{"ok":true}}}\n\n',
      4
    );
    assert.deepEqual(payload, { jsonrpc: "2.0", id: 4, result: { structuredContent: { ok: true } } });
  });

  it("maps HTTP 401, 403, 429, offline, and malformed tool payloads", async () => {
    await assert.rejects(
      () => callWithStatus(401),
      (error: unknown) => error instanceof PrometheeError && error.kind === "unauthenticated"
    );
    await assert.rejects(
      () => callWithStatus(403),
      (error: unknown) => error instanceof PrometheeError && error.kind === "forbidden"
    );
    await assert.rejects(
      () => callWithStatus(429, { "retry-after": "3" }),
      (error: unknown) => error instanceof PrometheeError && error.kind === "rate_limit" && /3/.test(error.message)
    );
    await assert.rejects(
      () =>
        new McpClient({
          fetch: async () => {
            throw Object.assign(new Error("fetch failed"), { code: "ENOTFOUND" });
          },
          getAccessToken: async () => "token",
        }).callTool("me"),
      (error: unknown) => error instanceof PrometheeError && error.kind === "offline"
    );
    await assert.rejects(
      () =>
        new McpClient({
          fetch: toolFetch({ jsonrpc: "2.0", id: 2, result: null }),
          getAccessToken: async () => "token",
        }).callTool("list_tasks"),
      (error: unknown) => error instanceof PrometheeError && error.kind === "malformed"
    );
  });
});

function toolFetch(payload: unknown): FetchLike {
  return async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { method?: string; id?: number };
    if (body.method === "initialize") return Response.json({ jsonrpc: "2.0", id: body.id, result: {} });
    if (body.method === "notifications/initialized") return new Response("", { status: 202 });
    return Response.json(payload);
  };
}

async function callWithStatus(status: number, headers?: Record<string, string>) {
  const fetchImpl: FetchLike = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { method?: string; id?: number };
    if (body.method === "initialize") return Response.json({ jsonrpc: "2.0", id: body.id, result: {} });
    if (body.method === "notifications/initialized") return new Response("", { status: 202 });
    return new Response(status === 403 ? "insufficient permissions" : "nope", { status, headers });
  };
  return new McpClient({ fetch: fetchImpl, getAccessToken: async () => "token" }).callTool("me");
}
