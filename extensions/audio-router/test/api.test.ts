// Tests for src/api.ts against a fake helper: a Node HTTP server on a temporary Unix socket.
// Run with `npm test` (plain `node --test`: Node strips the TypeScript types itself, no build step).

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";

import {
  ApiError,
  deleteRule,
  getState,
  HelperNotRunningError,
  putRule,
  putSystemVolume,
  type State,
  subscribeToState,
} from "../src/api.ts";

interface Received {
  method?: string;
  url?: string;
  headers: http.IncomingHttpHeaders;
  body: string;
}

let server: http.Server | undefined;
let socketPath = "";

/** Starts a fake helper that records the request and answers with `status` and `body`. */
async function fakeHelper(status: number, body?: unknown): Promise<Received> {
  socketPath = path.join(os.tmpdir(), `ar-test-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sock`);
  const received: Received = { headers: {}, body: "" };
  server = http.createServer((req, res) => {
    received.method = req.method;
    received.url = req.url;
    received.headers = req.headers;
    req.on("data", (chunk) => (received.body += chunk));
    req.on("end", () => {
      const text = body === undefined ? "" : JSON.stringify(body);
      res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) });
      res.end(text);
    });
  });
  await new Promise<void>((resolve) => server!.listen(socketPath, resolve));
  return received;
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
  fs.rmSync(socketPath, { force: true });
});

const state: State = {
  version: "0.1.0",
  permission: "granted",
  devices: [{ uid: "BuiltInSpeakerDevice", name: "MacBook Pro Speakers", transport: "built-in", isDefault: true }],
  apps: [{ bundleId: "com.apple.Music", name: "Music", isPlaying: true }],
  rules: [],
};

test("getState sends GET /v1/state and returns the parsed body", async () => {
  const received = await fakeHelper(200, state);
  assert.deepEqual(await getState({ socketPath }), state);
  assert.equal(received.method, "GET");
  assert.equal(received.url, "/v1/state");
});

test("putRule sends JSON with Content-Length (never chunked) to an encoded path", async () => {
  const rule = { bundleId: "com.apple.Music", deviceUID: "X", status: "active" };
  const received = await fakeHelper(200, rule);

  assert.deepEqual(await putRule("com.apple.Music", { deviceUID: "X", appName: "Music" }, { socketPath }), rule);
  assert.equal(received.method, "PUT");
  assert.equal(received.url, "/v1/rules/com.apple.Music");
  assert.deepEqual(JSON.parse(received.body), { deviceUID: "X", appName: "Music" });
  assert.equal(received.headers["content-length"], String(Buffer.byteLength(received.body)));
  assert.equal(received.headers["transfer-encoding"], undefined);
});

test("putRule with only a volume sends only the volume", async () => {
  const received = await fakeHelper(200, { bundleId: "com.apple.Music", deviceUID: "X", volume: 0.4, status: "active" });
  await putRule("com.apple.Music", { volume: 0.4 }, { socketPath });
  assert.deepEqual(JSON.parse(received.body), { volume: 0.4 });
});

test("putSystemVolume sends PUT /v1/system-volume with only what's given", async () => {
  const received = await fakeHelper(200, { deviceUID: "spk", deviceName: "Speakers", volume: 0.3, muted: false });
  const result = await putSystemVolume({ volume: 0.3 }, { socketPath });
  assert.equal(result.volume, 0.3);
  assert.equal(received.method, "PUT");
  assert.equal(received.url, "/v1/system-volume");
  assert.deepEqual(JSON.parse(received.body), { volume: 0.3 });
});

test("bundle IDs are percent-encoded in the path", async () => {
  const received = await fakeHelper(204);
  await deleteRule("odd id/x", { socketPath });
  assert.equal(received.url, "/v1/rules/odd%20id%2Fx");
});

test("deleteRule resolves on 204 with no body", async () => {
  const received = await fakeHelper(204);
  assert.equal(await deleteRule("com.apple.Music", { socketPath }), undefined);
  assert.equal(received.method, "DELETE");
});

test("an error envelope becomes an ApiError with status, code and message", async () => {
  await fakeHelper(400, { error: { code: "device_not_found", message: "No connected output device with UID X" } });
  await assert.rejects(putRule("com.apple.Music", { deviceUID: "X" }, { socketPath }), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 400);
    assert.equal(error.code, "device_not_found");
    assert.equal(error.message, "No connected output device with UID X");
    return true;
  });
});

test("no socket file means the helper isn't running", async () => {
  const missing = path.join(os.tmpdir(), "ar-test-missing.sock");
  await assert.rejects(getState({ socketPath: missing }), HelperNotRunningError);
});

test("a stale socket file (nobody listening) also means not running", async () => {
  socketPath = path.join(os.tmpdir(), `ar-test-stale-${process.pid}.sock`);
  fs.writeFileSync(socketPath, "");
  await assert.rejects(getState({ socketPath }), HelperNotRunningError);
});

test("a helper that never answers times out", async () => {
  socketPath = path.join(os.tmpdir(), `ar-test-hang-${process.pid}.sock`);
  server = http.createServer(() => {
    /* never respond */
  });
  await new Promise<void>((resolve) => server!.listen(socketPath, resolve));
  await assert.rejects(getState({ socketPath, timeoutMs: 100 }), /didn't answer in time/);
  server.closeAllConnections();
});

// MARK: - subscribeToState

/** Polls until `condition` holds (or fails the test after `ms`). */
async function waitFor(condition: () => boolean, ms = 2000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** A fake helper whose /v1/events sends one state per connection (version = connection number), then waits. */
async function streamingHelper(at?: string): Promise<{ open: http.ServerResponse[] }> {
  socketPath = at ?? path.join(os.tmpdir(), `ar-sse-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sock`);
  let count = 0;
  const open: http.ServerResponse[] = [];
  server = http.createServer((req, res) => {
    assert.equal(req.url, "/v1/events");
    count += 1;
    res.writeHead(200, { "Content-Type": "text/event-stream", Connection: "close" });
    res.write(`event: state\ndata: ${JSON.stringify({ ...state, version: String(count) })}\n\n`);
    res.write(": keep-alive\n\n");
    open.push(res);
  });
  await new Promise<void>((resolve) => server!.listen(socketPath, resolve));
  return { open };
}

test("subscribeToState delivers each state, and reconnects when the stream ends", async () => {
  const helper = await streamingHelper();
  const versions: string[] = [];
  const subscription = subscribeToState((s) => versions.push(s.version), { socketPath, retryMs: 20 });
  try {
    await waitFor(() => versions.length === 1);
    helper.open[0].end(); // the helper closes the stream (e.g. it quit and came back)
    await waitFor(() => versions.length === 2);
    assert.deepEqual(versions, ["1", "2"]); // the keep-alive comment produced nothing
  } finally {
    subscription.close();
    server!.closeAllConnections();
  }
});

test("subscribeToState waits for a helper that isn't running yet", async () => {
  const late = path.join(os.tmpdir(), `ar-sse-late-${process.pid}.sock`);
  fs.rmSync(late, { force: true });
  const versions: string[] = [];
  const subscription = subscribeToState((s) => versions.push(s.version), { socketPath: late, retryMs: 20, maxRetryMs: 40 });
  try {
    await new Promise((resolve) => setTimeout(resolve, 80)); // a few attempts fail with ENOENT
    assert.equal(versions.length, 0);
    await streamingHelper(late); // AudioRouter starts
    await waitFor(() => versions.length === 1);
  } finally {
    subscription.close();
    server?.closeAllConnections();
  }
});

test("close() hangs up and stops reconnecting", async () => {
  const helper = await streamingHelper();
  let received = 0;
  const subscription = subscribeToState(() => (received += 1), { socketPath, retryMs: 10 });
  await waitFor(() => received === 1);
  const closed = new Promise<void>((resolve) => helper.open[0].on("close", () => resolve()));
  subscription.close();
  await closed; // the helper sees the client go
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(helper.open.length, 1); // no reconnect after close
});
