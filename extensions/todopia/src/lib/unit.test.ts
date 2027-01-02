import { describe, expect, it } from "vitest";
import { Auth, AuthError, CLIENT_ID } from "./auth";
import { createArgs, MAX_TITLE, newCapture } from "./capture";
import { authorizer, FakeTodopia, MemoryKV, MemoryTokens, SERVER } from "./fake.test-util";
import { callTool, HttpError, mayHaveArrived } from "./mcp";
import { LEASE_MS, Queue } from "./queue";
import { quickAddWords, sendNowWords, waitingWords } from "./words";

describe("newCapture", () => {
  it("trims the line and the notes, and makes runs of spaces one", () => {
    expect(newCapture("  Buy \n milk ", "  2% ", 5, "i")).toEqual({
      id: "i",
      title: "Buy milk",
      notes: "2%",
      createdAt: 5,
    });
    expect(newCapture("x", "   ", 5, "i")).toEqual({ id: "i", title: "x", createdAt: 5 });
  });

  it("is nothing for a blank line", () => {
    expect(newCapture("  \t ", "notes", 5, "i")).toBeUndefined();
  });

  it("cuts the title to todopia's limit without splitting a character", () => {
    const c = newCapture("😀".repeat(MAX_TITLE + 3), undefined, 0, "i")!;
    expect(Array.from(c.title)).toHaveLength(MAX_TITLE);
    expect(c.title.endsWith("😀")).toBe(true);
  });

  it("is one task without a list (the Inbox), with notes as its description", () => {
    expect(createArgs(newCapture("A", "b", 0, "i")!)).toEqual({ tasks: [{ title: "A", description: "b" }] });
    expect(createArgs(newCapture("A", undefined, 0, "i")!)).toEqual({ tasks: [{ title: "A" }] });
  });
});

describe("Queue", () => {
  it("keeps each capture under its own key and lists them oldest first", async () => {
    const kv = new MemoryKV();
    const q = new Queue(kv);
    await q.put({ id: "b", title: "B", createdAt: 2 });
    await q.put({ id: "a", title: "A", createdAt: 1 });
    expect([...kv.map.keys()].sort()).toEqual(["capture:a", "capture:b"]);
    expect((await q.list()).map((c) => c.id)).toEqual(["a", "b"]);
    await q.remove("a");
    expect((await q.list()).map((c) => c.id)).toEqual(["b"]);
  });

  it("leaves values it cannot read in place, unlisted", async () => {
    const kv = new MemoryKV();
    kv.map.set("capture:x", "{not json");
    kv.map.set("capture:y", JSON.stringify({ id: "other", title: "T", createdAt: 1 }));
    kv.map.set("unrelated", "1");
    expect(await new Queue(kv).list()).toEqual([]);
    expect(kv.map.size).toBe(3);
  });

  it("lets one run hold the lease until it lapses or is released", async () => {
    const q = new Queue(new MemoryKV());
    expect(await q.acquire("a", 0)).toBe(true);
    expect(await q.acquire("b", 1)).toBe(false);
    expect(await q.renew("b", 1)).toBe(false);
    expect(await q.renew("a", LEASE_MS - 1)).toBe(true);
    expect(await q.acquire("b", LEASE_MS + 1)).toBe(false); // renewed
    expect(await q.acquire("b", 2 * LEASE_MS)).toBe(true); // lapsed
    await q.release("a"); // not its lease any more
    expect(await q.acquire("a", 2 * LEASE_MS)).toBe(false);
    await q.release("b");
    expect(await q.acquire("a", 2 * LEASE_MS)).toBe(true);
  });
});

describe("callTool", () => {
  it("posts a stateless tools/call with the bearer token and the protocol version", async () => {
    let seen: RequestInit | undefined;
    const r = await callTool(
      async (_url, init) => {
        seen = init;
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { ok: 1 } } }));
      },
      SERVER,
      "tpa_1",
      "create_tasks",
      { a: 1 },
    );
    expect(r).toEqual({ kind: "ok", value: { ok: 1 } });
    const h = new Headers(seen?.headers);
    expect(h.get("Authorization")).toBe("Bearer tpa_1");
    expect(h.get("MCP-Protocol-Version")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.parse(String(seen?.body))).toEqual({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "create_tasks", arguments: { a: 1 } },
    });
  });

  it("reads the text content when there is no structured one, and a refusal's words", async () => {
    const answer = (result: unknown) => async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
    expect(await callTool(answer({ content: [{ type: "text", text: '{"x":2}' }] }), SERVER, "t", "n", {})).toEqual({
      kind: "ok",
      value: { x: 2 },
    });
    expect(
      await callTool(answer({ isError: true, content: [{ type: "text", text: "No." }] }), SERVER, "t", "n", {}),
    ).toEqual({
      kind: "refused",
      message: "No.",
    });
  });

  it("throws an HttpError for a status or a JSON-RPC error", async () => {
    await expect(callTool(async () => new Response("", { status: 401 }), SERVER, "t", "n", {})).rejects.toMatchObject({
      status: 401,
    });
    const rpcError = async () =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -1, message: "m" } }));
    await expect(callTool(rpcError, SERVER, "t", "n", {})).rejects.toBeInstanceOf(HttpError);
  });
});

describe("mayHaveArrived", () => {
  const net = (code: string) => new TypeError("fetch failed", { cause: Object.assign(new Error(code), { code }) });

  it("is false only for what proves the request never left, or todopia's own refusal", () => {
    expect(mayHaveArrived(net("ENOTFOUND"))).toBe(false);
    expect(mayHaveArrived(net("ECONNREFUSED"))).toBe(false);
    expect(mayHaveArrived(new HttpError(429, ""))).toBe(false);
    expect(mayHaveArrived(new HttpError(401, ""))).toBe(false);
  });

  it("is true for a reset, a timeout, a 5xx or anything unknown", () => {
    expect(mayHaveArrived(net("ECONNRESET"))).toBe(true);
    expect(mayHaveArrived(new DOMException("timed out", "TimeoutError"))).toBe(true);
    expect(mayHaveArrived(new HttpError(502, ""))).toBe(true);
    expect(mayHaveArrived(new Error("?"))).toBe(true);
  });
});

describe("Auth", () => {
  it("exchanges the code with the client id, verifier, redirect and resource the browser step used", async () => {
    const server = new FakeTodopia();
    const tokens = new MemoryTokens();
    const auth = new Auth(server.fetch, SERVER, tokens, authorizer());
    expect(await auth.token(true)).toBe("tpa_m1");
    const p = new URLSearchParams(String(server.calls[0].body));
    expect(Object.fromEntries(p)).toEqual({
      grant_type: "authorization_code",
      client_id: "https://raycast.test/cimd.json",
      code: "tpc_good",
      code_verifier: "v".repeat(43),
      redirect_uri: "com.raycast:/oauth",
      resource: `${SERVER}/mcp`,
    });
    expect(tokens.tokens).toEqual({ accessToken: "tpa_m1", refreshToken: "tpr_m1", expired: false });
  });

  it("refreshes with Raycast's client id and drops tokens todopia refuses", async () => {
    const server = new FakeTodopia();
    const tokens = new MemoryTokens({ accessToken: "a", refreshToken: "tpr_1", expired: true });
    const auth = new Auth(server.fetch, SERVER, tokens, authorizer());
    expect(await auth.token(false)).toBe("tpa_m1");
    expect(new URLSearchParams(String(server.calls[0].body)).get("client_id")).toBe(CLIENT_ID);
    tokens.tokens = { accessToken: "a", refreshToken: "tpr_reused", expired: true };
    expect(await auth.token(false)).toBeUndefined();
    expect(tokens.tokens).toBeUndefined();
  });

  it("throws an AuthError when todopia refuses the code, and the network's error as it is", async () => {
    const server = new FakeTodopia();
    await expect(
      new Auth(server.fetch, SERVER, new MemoryTokens(), authorizer("tpc_bad")).token(true),
    ).rejects.toBeInstanceOf(AuthError);
    server.fail("/oauth/token", { kind: "offline" });
    const tokens = new MemoryTokens({ accessToken: "a", refreshToken: "tpr_1", expired: true });
    await expect(new Auth(server.fetch, SERVER, tokens, authorizer()).token(true)).rejects.toBeInstanceOf(TypeError);
    expect(tokens.tokens?.refreshToken).toBe("tpr_1"); // kept: the network failed, not the token
  });
});

describe("words", () => {
  const c = (id: string) => ({ id, title: id, createdAt: 0 });

  it("tells Quick Add's own capture's fate", () => {
    expect(quickAddWords("a", { added: [c("a")], refused: [] })).toBe("Added to todopia");
    expect(quickAddWords("a", { added: [c("z"), c("a")], refused: [] })).toBe("Added to todopia, with 1 saved earlier");
    expect(quickAddWords("a", { added: [], refused: [], stop: "offline" })).toMatch(/^Saved — /);
    expect(quickAddWords("a", { added: [], refused: [{ capture: c("a"), reason: "Too long." }] })).toMatch(
      /didn't take it: Too long\. It's on the clipboard/,
    );
  });

  it("counts what waits, and tells Send Now's result", () => {
    expect(waitingWords(1)).toBe("1 task waiting to sync");
    expect(waitingWords(3)).toBe("3 tasks waiting to sync");
    expect(sendNowWords({ added: [], refused: [] })).toBe("Nothing waiting — every task is in todopia");
    expect(sendNowWords({ added: [c("a"), c("b")], refused: [] })).toBe("Added 2 tasks to todopia");
    expect(sendNowWords({ added: [], refused: [], stop: "signin" })).toBe("Not sent — sign in to todopia to add it");
  });
});
