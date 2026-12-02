import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as net from "node:net";
import * as path from "node:path";
import { after, afterEach, before, test } from "node:test";
import { sendRequest } from "../src/lib/voyager/client.ts";

// Uses a short /tmp path because macOS limits sockaddr_un paths to 104 bytes.
let dir = "";
let socketPath = "";
let server: net.Server | undefined;
let counter = 0;
const sockets = new Set<net.Socket>();

before(() => {
  dir = mkdtempSync("/tmp/vy-");
});

after(() => {
  rmSync(dir, { recursive: true, force: true });
});

afterEach(closeServer);

async function closeServer(): Promise<void> {
  const current = server;
  server = undefined;
  for (const socket of sockets) socket.destroy();
  sockets.clear();
  if (current) await new Promise<void>((resolve) => current.close(() => resolve()));
}

function listen(onConnection: (socket: net.Socket) => void): Promise<void> {
  socketPath = path.join(dir, `s${(counter += 1)}.sock`);
  return new Promise((resolve) => {
    server = net
      .createServer((socket) => {
        sockets.add(socket);
        onConnection(socket);
      })
      .listen(socketPath, () => resolve());
  });
}

function envelope(requestId: string, extra: object = {}) {
  return JSON.stringify({ protocol_version: 2, request_id: requestId, instance_id: "inst", status: "ok", ...extra });
}

test("sends one line and parses the response", async () => {
  let received = "";
  await listen((socket) => {
    socket.on("data", (chunk) => {
      received += chunk.toString();
      if (received.endsWith("\n")) {
        const request = JSON.parse(received) as { request_id: string };
        socket.end(envelope(request.request_id, { app_version: "1", requests: [] }) + "\n");
      }
    });
  });
  const result = await sendRequest(socketPath, "hello", {}, { requestId: "abc" });
  assert.equal(result.kind, "response");
  assert.equal(JSON.parse(received).type, "hello");
  if (result.kind === "response") assert.equal(result.envelope.instanceId, "inst");
});

test("reassembles fragmented responses", async () => {
  await listen((socket) => {
    socket.once("data", () => {
      const line = envelope("abc", { items: [] }) + "\n";
      socket.write(line.slice(0, 10));
      setTimeout(() => socket.write(line.slice(10, 30)), 10);
      setTimeout(() => socket.end(line.slice(30)), 20);
    });
  });
  const result = await sendRequest(socketPath, "location.list", {}, { requestId: "abc" });
  assert.equal(result.kind, "response");
});

test("ignores data after the first LF", async () => {
  await listen((socket) => {
    socket.once("data", () => socket.end(envelope("abc") + "\n" + "garbage"));
  });
  const result = await sendRequest(socketPath, "hello", {}, { requestId: "abc" });
  assert.equal(result.kind, "response");
});

test("mismatched request_id or non-JSON becomes malformed", async () => {
  await listen((socket) => {
    socket.once("data", () => socket.end(envelope("other") + "\n"));
  });
  assert.equal((await sendRequest(socketPath, "hello", {}, { requestId: "abc" })).kind, "malformed");
  await closeServer();
  await listen((socket) => {
    socket.once("data", () => socket.end("nope\n"));
  });
  assert.equal((await sendRequest(socketPath, "hello", {}, { requestId: "abc" })).kind, "malformed");
});

test("closing without LF is malformed; closing without a response is io_error", async () => {
  await listen((socket) => {
    socket.once("data", () => socket.end(envelope("abc")));
  });
  assert.equal((await sendRequest(socketPath, "hello", {}, { requestId: "abc" })).kind, "malformed");
  await closeServer();
  await listen((socket) => {
    socket.once("data", () => socket.end());
  });
  assert.equal((await sendRequest(socketPath, "hello", {}, { requestId: "abc" })).kind, "io_error");
});

test("responses above the limit become oversize", async () => {
  await listen((socket) => {
    socket.once("data", () => socket.write("x".repeat(2048)));
  });
  const result = await sendRequest(socketPath, "hello", {}, { requestId: "abc", maxResponseBytes: 1024 });
  assert.equal(result.kind, "oversize");
});

test("no response within the deadline becomes timeout", async () => {
  await listen(() => {
    // Never responds.
  });
  const result = await sendRequest(socketPath, "hello", {}, { requestId: "abc", timeoutMs: 50 });
  assert.equal(result.kind, "timeout");
});

test("a missing socket file becomes no_socket", async () => {
  const result = await sendRequest(path.join(dir, "missing.sock"), "hello");
  assert.equal(result.kind, "no_socket");
});

test("a refused connection becomes no_socket", async () => {
  await listen(() => {});
  const stale = socketPath;
  await closeServer();
  // close removes the socket file, so create a stale socket file separately.
  const { execFileSync } = await import("node:child_process");
  // Leave the socket file behind after the listener exits.
  execFileSync(process.execPath, [
    "-e",
    "require('node:net').createServer().listen(process.argv[1], () => process.exit(0))",
    stale,
  ]);
  const result = await sendRequest(stale, "hello");
  assert.equal(result.kind, "no_socket");
});
