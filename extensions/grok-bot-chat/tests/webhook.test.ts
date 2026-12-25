import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeWebhookKey, parseWebhookTarget, sendWebhook, webhookFailureMessage } from "../src/lib/webhook";

const key = "super-secret-key";

test("normalizes a pasted authorization header and accepts only http(s) URLs", () => {
  assert.equal(normalizeWebhookKey("  Authorization: Bearer super-secret-key  "), key);
  assert.deepEqual(parseWebhookTarget(" https://example.com/hook ", `Bearer ${key}`), {
    url: "https://example.com/hook",
    key,
  });
  assert.equal(parseWebhookTarget("file:///tmp/hook", key), null);
  assert.equal(parseWebhookTarget("https://example.com/hook", "   "), null);
  assert.equal(parseWebhookTarget("not a url", key), null);
});

test("posts the message as JSON and keeps the key out of the body", async () => {
  let captured: { url: string; init: RequestInit } | undefined;
  const fetchImpl: typeof fetch = async (url, init) => {
    captured = { url: String(url), init: init ?? {} };
    return new Response("accepted", { status: 200 });
  };

  const result = await sendWebhook({ url: "https://example.com/hook", key }, "Hello there", fetchImpl);
  assert.deepEqual(result, { ok: true });
  assert.equal(captured?.url, "https://example.com/hook");
  assert.equal(captured?.init.method, "POST");
  const headers = new Headers(captured?.init.headers);
  assert.equal(headers.get("authorization"), `Bearer ${key}`);
  assert.equal(captured?.init.body, JSON.stringify({ message: "Hello there" }));
  assert.equal(String(captured?.init.body).includes(key), false);
});

test("describes a non-200 response without repeating the response body or the key", async () => {
  const fetchImpl: typeof fetch = async () => new Response(`denied ${key}`, { status: 401 });
  const result = await sendWebhook({ url: "https://example.com/hook", key }, "Hello", fetchImpl);
  assert.deepEqual(result, { ok: false, kind: "http", status: 401 });
  if (result.ok) return;
  const message = webhookFailureMessage(result);
  assert.match(message, /401/);
  assert.match(message, /paused/i);
  assert.match(message, /key is current/i);
  assert.match(message, /hourly limits/i);
  assert.equal(message.includes(key), false);
  assert.equal(message.includes("denied"), false);
});

test("describes a network failure without the thrown error text", async () => {
  const fetchImpl: typeof fetch = async () => {
    throw new Error(`connect failed ${key} https://example.com/hook`);
  };
  const result = await sendWebhook({ url: "https://example.com/hook", key }, "Hello", fetchImpl);
  assert.deepEqual(result, { ok: false, kind: "network" });
  if (result.ok || result.kind !== "network") return;
  const message = webhookFailureMessage(result);
  assert.match(message, /connection/i);
  assert.equal(message.includes(key), false);
  assert.equal(message.includes("example.com"), false);
});
