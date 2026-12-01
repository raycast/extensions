import assert from "node:assert/strict";
import { test } from "node:test";
import { createSecret, decryptPayload, encryptSecret, OtsError } from "./ots";

const EU_KEY = "xLNkEyYKlS4Fu3ieSZtjY34rG9DeQXeY3a3QvGwA";

function okResponse() {
  return new Response(JSON.stringify({ id: "abc", expiresAt: 1800000000 }), {
    status: 200,
    headers: { "X-View-Url": "https://ots.sniptt.com/view/abc" },
  });
}

test("round-trips ascii", () => {
  const { payloadBase64, keyBase64Url } = encryptSecret("hunter2");
  assert.equal(decryptPayload(payloadBase64, keyBase64Url), "hunter2");
});

test("round-trips unicode", () => {
  const text = "pässwörd 🔐\n日本";
  const { payloadBase64, keyBase64Url } = encryptSecret(text);
  assert.equal(decryptPayload(payloadBase64, keyBase64Url), text);
});

test("payload layout", () => {
  const text = "pässwörd 🔐";
  const { payloadBase64, keyBase64Url } = encryptSecret(text);
  assert.equal(Buffer.from(payloadBase64, "base64").length, 12 + Buffer.byteLength(text) + 16);
  assert.equal(Buffer.from(keyBase64Url, "base64url").length, 32);
  assert.equal(keyBase64Url.length, 44);
  assert.ok(keyBase64Url.endsWith("="));
});

test("fresh key and nonce each call", () => {
  const first = encryptSecret("same");
  const second = encryptSecret("same");
  assert.notEqual(first.payloadBase64, second.payloadBase64);
  assert.notEqual(first.keyBase64Url, second.keyBase64Url);
});

test("createSecret posts expected request", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return okResponse();
  }) as unknown as typeof fetch;
  await createSecret({
    plaintext: "hunter2",
    expiresInSeconds: 3600,
    region: "eu-central-1",
    clientVersion: "1.2.3",
    fetchImpl,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://ots.eu-central-1.api.sniptt.com/secrets");
  assert.equal(calls[0].init.method, "POST");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers["X-Api-Key"], EU_KEY);
  assert.equal(headers["X-Client-Name"], "ots-raycast");
  assert.equal(headers["X-Client-Version"], "1.2.3");
  const body = JSON.parse(calls[0].init.body as string);
  assert.equal(body.expiresIn, 3600);
  assert.equal(typeof body.encryptedBytes, "string");
});

test("createSecret builds share link", async () => {
  let posted = "";
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    posted = JSON.parse(init.body as string).encryptedBytes;
    return okResponse();
  }) as unknown as typeof fetch;
  const result = await createSecret({
    plaintext: "pässwörd 🔐",
    expiresInSeconds: 3600,
    region: "eu-central-1",
    clientVersion: "1.2.3",
    fetchImpl,
  });
  assert.ok(result.url.startsWith("https://ots.sniptt.com/view/abc?"));
  const url = new URL(result.url);
  assert.equal(url.searchParams.get("ref"), "ots-raycast");
  assert.equal(url.searchParams.get("region"), "eu-central-1");
  assert.equal(url.searchParams.get("v"), "1.2.3");
  assert.equal(decryptPayload(posted, url.hash.slice(1)), "pässwörd 🔐");
});

test("throws OtsError on non-2xx", async () => {
  const fetchImpl = (async () => new Response("rate limited", { status: 429 })) as unknown as typeof fetch;
  await assert.rejects(
    createSecret({ plaintext: "x", expiresInSeconds: 300, region: "us-east-1", clientVersion: "1", fetchImpl }),
    (error: unknown) => error instanceof OtsError && error.status === 429 && error.message.includes("429"),
  );
});

test("throws when X-View-Url missing", async () => {
  const fetchImpl = (async () =>
    new Response(JSON.stringify({ id: "abc", expiresAt: 1 }), { status: 200 })) as unknown as typeof fetch;
  await assert.rejects(
    createSecret({ plaintext: "x", expiresInSeconds: 300, region: "us-east-1", clientVersion: "1", fetchImpl }),
    (error: unknown) => error instanceof OtsError && error.message.includes("X-View-Url"),
  );
});

test("wraps network errors", async () => {
  const fetchImpl = (async () => {
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch;
  await assert.rejects(
    createSecret({ plaintext: "x", expiresInSeconds: 300, region: "us-east-1", clientVersion: "1", fetchImpl }),
    (error: unknown) => error instanceof OtsError && error.message.includes("fetch failed"),
  );
});

test("times out", async () => {
  const fetchImpl = (async () => {
    throw new DOMException("The operation timed out", "TimeoutError");
  }) as unknown as typeof fetch;
  await assert.rejects(
    createSecret({ plaintext: "x", expiresInSeconds: 300, region: "us-east-1", clientVersion: "1", fetchImpl }),
    (error: unknown) => error instanceof OtsError && error.message === "Request timed out after 15 seconds",
  );
});

test("includes network error code", async () => {
  const fetchImpl = (async () => {
    throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
  }) as unknown as typeof fetch;
  await assert.rejects(
    createSecret({ plaintext: "x", expiresInSeconds: 300, region: "us-east-1", clientVersion: "1", fetchImpl }),
    (error: unknown) => error instanceof OtsError && error.message === "fetch failed (ENOTFOUND)",
  );
});

test("throws on invalid X-View-Url", async () => {
  const fetchImpl = (async () =>
    new Response(JSON.stringify({ id: "abc" }), {
      status: 200,
      headers: { "X-View-Url": "/view/abc" },
    })) as unknown as typeof fetch;
  await assert.rejects(
    createSecret({ plaintext: "x", expiresInSeconds: 300, region: "us-east-1", clientVersion: "1", fetchImpl }),
    (error: unknown) => error instanceof OtsError && error.message.includes("X-View-Url"),
  );
});
