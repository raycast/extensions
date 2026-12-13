import assert from "node:assert/strict";
import test from "node:test";
import {
  AuthenticationError,
  approval,
  baseURL,
  counts,
  link,
  page,
} from "../src/client.ts";

const server = { server: "http://127.0.0.1:8000/", sessionKey: "test-key" };
const item = {
  id: "7c929e3c-aac3-58bd-aa9a-04fbbff21b03",
  title: "Test conversation",
  execution_status: approval,
  workspace: { working_dir: "/home/test/storefront" },
  updated_at: "2026-12-13T10:00:00Z",
  agent: { privateField: "must-not-be-cached" },
};

test("remote keys require HTTPS, not URL credentials", () => {
  assert.equal(baseURL("https://example.test/oh/"), "https://example.test/oh");
  assert.equal(baseURL("http://[::1]:8000/"), "http://[::1]:8000");
  for (const bad of [
    "file:///tmp/server",
    "http://open.test",
    "https://user:pw@example.test",
    "https://example.test/?secret=1",
  ]) {
    assert.throws(() => baseURL(bad));
  }
  assert.equal(
    link(server, item.id),
    server.server + "conversations/" + item.id,
  );
  assert.equal(
    link({ ...server, canvas: "https://ui.example.test/canvas/" }, item.id),
    "https://ui.example.test/canvas/conversations/" + item.id,
  );
});

test("valid counts include zero and exclude idle chats", async (t) => {
  const seen: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      const url = new URL(input);
      assert.equal(url.pathname, "/api/conversations/count");
      assert.equal(init.redirect, "error");
      assert.equal(
        new Headers(init.headers).get("X-Session-API-Key"),
        "test-key",
      );
      assert.ok(!input.includes("test-key"));
      const status = url.searchParams.get("status")!;
      seen.push(status);
      return Response.json(status === approval ? 0 : 3);
    },
  );
  assert.deepEqual(await counts(server), { waiting: 0, running: 3 });
  assert.deepEqual(seen.sort(), ["running", approval]);
});

test("a missing count stays unknown and never becomes zero", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json(url.includes(approval) ? -1 : 0),
  );
  assert.deepEqual(await counts(server), { waiting: undefined, running: 0 });
});

test("session keys and response bodies stay out of errors", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("do not display this", { status: 401 }),
  );
  await assert.rejects(counts(server), {
    message: "Check the Session API Key in Preferences.",
  });
  await assert.rejects(page(server, "all"), AuthenticationError);
});

test("server outages leave the other count usable and distinguish a full outage from a bad key", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (url: string) =>
    url.includes(approval)
      ? Response.json(1)
      : new Response(null, { status: 503 }),
  );
  assert.deepEqual(await counts(server), { waiting: 1, running: undefined });
  mock.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await assert.rejects(counts(server), /HTTP 503/);
});

test("search follows cursors and keeps just the visible conversation fields", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/api/conversations/search");
    assert.equal(url.searchParams.get("page_id"), "1+/=");
    assert.equal(url.searchParams.get("sort_order"), "UPDATED_AT_DESC");
    assert.equal(url.searchParams.get("status"), approval);
    return Response.json({ items: [item], next_page_id: "more" });
  });
  const result = await page(server, approval, "1+/=");
  assert.equal(result.cursor, "more");
  assert.equal(result.hasMore, true);
  assert.equal(result.data[0].workspace, "storefront");
  assert.equal(
    result.data[0].updated?.toISOString(),
    "2026-12-13T10:00:00.000Z",
  );
  assert.ok(!JSON.stringify(result).includes("must-not-be-cached"));
});

test("servers ignoring a status filter cannot silently list idle chats as approvals", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [{ ...item, execution_status: "idle" }] }),
  );
  await assert.rejects(page(server, approval), /conversations API/);
});

test("timeout or non-JSON responses show setup errors", async (t) => {
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("<html/>"),
  );
  await assert.rejects(counts(server), /conversations API/);
  mock.mock.mockImplementation(async () => {
    throw new Error("local transport details");
  });
  await assert.rejects(page(server, "all"), /Start OpenHands/);
});
