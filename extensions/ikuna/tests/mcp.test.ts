import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import { createStdoutSchemaNormalizer } from "../assets/ikuna-mcp/bin/ikuna-mcp.mjs";
import {
  HELPER_MISSING_CODE,
  HELPER_MISSING_MESSAGE,
  MAX_STDOUT_LINE_BYTES,
  OVERSIZE_CODE,
  TIMEOUT_CODE,
  TIMEOUT_MESSAGE,
} from "../src/helper.ts";
import { IkunaMcpClient, type SpawnFn } from "../src/mcp.ts";

interface FakeChild extends EventEmitter {
  stdin: PassThrough;
  stdout: PassThrough;
  stderr: PassThrough;
  exitCode: number | null;
  killed?: NodeJS.Signals;
  kill: (signal?: NodeJS.Signals) => boolean;
}

function createFakeChild(): FakeChild {
  const child = new EventEmitter() as FakeChild;
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.exitCode = null;
  child.kill = (signal?: NodeJS.Signals) => {
    child.killed = signal ?? "SIGTERM";
    child.exitCode = 0;
    queueMicrotask(() => child.emit("close", 0));
    return true;
  };
  return child;
}

function spawnFake(child: FakeChild, onRequest?: (message: { id?: number; method?: string }) => boolean): SpawnFn {
  child.stdin.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString().split("\n")) {
      if (!line.trim()) continue;
      const message = JSON.parse(line) as { id?: number; method?: string };
      if (onRequest?.(message) === false) continue;
      if (message.method === "initialize" && typeof message.id === "number") {
        child.stdout.write(
          `${JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { protocolVersion: "2025-11-25" } })}\n`,
        );
      }
    }
  });
  return (command, args) => {
    assert.equal(command, process.execPath);
    assert.deepEqual(args, ["/tmp/bundled/ikuna-mcp.mjs"]);
    return child as never;
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 500): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error("timed out waiting for session state");
}

describe("IkunaMcpClient session", () => {
  it("does not spawn if closed while checking the bundled helper", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ikuna-mcp-close-"));
    const helperPath = join(directory, "helper.mjs");
    // A real access check, with no dependency on a running Ikuna app.
    await writeFile(helperPath, 'process.stdin.resume();\n');
    const client = new IkunaMcpClient({ helperPath, requestTimeoutMs: 200 });
    const pending = client.listIkunas();
    try {
      await client.close();
      await assert.rejects(pending, /The Ikuna MCP session has already closed/);
      assert.equal(client.sessionChild, null);
    } finally {
      await client.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("reports the size limit for complete and split oversized relay lines", async () => {
    for (const suffix of ["\n", ""]) {
      const child = createFakeChild();
      let requestStarted = false;
      const client = new IkunaMcpClient({
        helperPath: "/tmp/bundled/ikuna-mcp.mjs",
        spawn: spawnFake(child, (message) => {
          if (message.method === "tools/call") requestStarted = true;
          return true;
        }),
      });
      const output: string[] = [];
      const relay = createStdoutSchemaNormalizer((line: string) => {
        output.push(line);
        child.stdout.write(line);
      });
      const pending = client.listIkunas();
      const rejected = assert.rejects(pending, { code: OVERSIZE_CODE });
      try {
        await waitFor(() => requestStarted);
        relay.push("x".repeat(MAX_STDOUT_LINE_BYTES + 1) + suffix);
        relay.push('unexpected tail\n{"jsonrpc":"2.0","id":2}\n');
        relay.flush();
        await rejected;
        assert.equal(output.length, 1);
        assert.equal(child.killed, "SIGTERM");
      } finally {
        await client.close();
      }
    }
  });

  it("sets child to null when the helper closes", async () => {
    const child = createFakeChild();
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 200,
      spawn: spawnFake(child, (message) => message.method !== "tools/call"),
    });
    const pending = client.listIkunas();
    await waitFor(() => client.sessionChild !== null);
    child.emit("close", 0);
    assert.equal(client.sessionChild, null);
    await pending.catch(() => undefined);
    await client.close();
  });

  it("close() kills the child", async () => {
    const child = createFakeChild();
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 200,
      spawn: spawnFake(child, (message) => message.method !== "tools/call"),
    });
    const pending = client.listIkunas();
    await waitFor(() => client.sessionChild !== null);
    await client.close();
    assert.equal(child.killed, "SIGTERM");
    assert.equal(client.sessionChild, null);
    await pending.catch(() => undefined);
  });

  it("close() rejects pending requests", async () => {
    const child = createFakeChild();
    let toolsCallStarted = false;
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 200,
      spawn: spawnFake(child, (message) => {
        if (message.method === "tools/call") {
          toolsCallStarted = true;
          return false;
        }
        return true;
      }),
    });
    const pending = client.listIkunas();
    await waitFor(() => toolsCallStarted);
    await client.close();
    await assert.rejects(pending, /The Ikuna MCP session closed before the request completed/);
  });

  it("surfaces helper stderr on unexpected exit", async () => {
    const child = createFakeChild();
    let toolsCallStarted = false;
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 200,
      spawn: spawnFake(child, (message) => {
        if (message.method === "tools/call") {
          toolsCallStarted = true;
          return false;
        }
        return true;
      }),
    });
    const pending = client.listIkunas();
    await waitFor(() => toolsCallStarted);
    child.stderr.write(
      "[ikuna-mcp] started; bridging to com.brnsft.Ikuna.BridgeServiceXPC\n[ikuna-mcp] helper exploded\n",
    );
    child.emit("close", 1);
    await assert.rejects(pending, (error: Error) => {
      assert.match(error.message, /helper exploded/);
      assert.doesNotMatch(error.message, /\[ikuna-mcp]/);
      assert.doesNotMatch(error.message, /bridging/);
      return true;
    });
    await client.close();
  });

  it("handles stdin write errors", async () => {
    const child = createFakeChild();
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      spawn: spawnFake(child),
    });
    const pending = client.listIkunas();
    await new Promise((resolve) => setImmediate(resolve));
    child.stdin.emit("error", new Error("EPIPE"));
    await assert.rejects(pending, /Could not write to the Ikuna helper: EPIPE/);
    assert.equal(client.sessionChild, null);
    await client.close();
  });

  it("closes the session when a request times out and kills the child", async () => {
    const child = createFakeChild();
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 40,
      spawn: spawnFake(child, (message) => message.method !== "tools/call"),
    });
    await assert.rejects(client.listIkunas(), (error: Error & { code?: string }) => {
      assert.equal(error.code, TIMEOUT_CODE);
      assert.match(error.message, new RegExp(TIMEOUT_MESSAGE));
      return true;
    });
    assert.equal(child.killed, "SIGTERM");
    assert.equal(client.sessionChild, null);
    await client.close();
  });

  it("handles malformed JSON without crashing", async () => {
    const child = createFakeChild();
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 200,
      spawn: spawnFake(child, (message) => {
        if (message.method === "tools/call") {
          child.stdout.write("not-json\n");
          return false;
        }
        return true;
      }),
    });
    await assert.rejects(client.listIkunas(), /The Ikuna helper returned malformed JSON-RPC/);
    await client.close();
  });

  it("discards oversize stdout lines without hanging", async () => {
    const child = createFakeChild();
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 200,
      spawn: spawnFake(child, (message) => {
        if (message.method === "tools/call") {
          child.stdout.write(`${"x".repeat(MAX_STDOUT_LINE_BYTES + 1)}\n`);
          return false;
        }
        return true;
      }),
    });
    await assert.rejects(client.listIkunas(), (error: Error & { code?: string }) => {
      assert.equal(error.code, OVERSIZE_CODE);
      assert.equal(error.message, "Ikuna could not complete the request.");
      return true;
    });
    await client.close();
  });

  it("kills the child when spawn fails then close() runs", async () => {
    const child = createFakeChild();
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 200,
      spawn: (command, args) => {
        assert.equal(command, process.execPath);
        assert.deepEqual(args, ["/tmp/bundled/ikuna-mcp.mjs"]);
        queueMicrotask(() => child.emit("error", new Error("ENOENT")));
        return child as never;
      },
    });
    await assert.rejects(client.listIkunas(), /Could not start the Ikuna helper: ENOENT/);
    assert.equal(child.killed, "SIGTERM");
    assert.equal(client.sessionChild, null);
    await client.close();
  });

  it("gives in-flight requests the timeout message, not session closed", async () => {
    const child = createFakeChild();
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 40,
      spawn: spawnFake(child, (message) => message.method !== "tools/call"),
    });
    const first = client.listIkunas();
    const second = client.listIkunas();
    await assert.rejects(first, (error: Error & { code?: string }) => {
      assert.equal(error.code, TIMEOUT_CODE);
      assert.match(error.message, new RegExp(TIMEOUT_MESSAGE));
      return true;
    });
    await assert.rejects(second, (error: Error & { code?: string }) => {
      assert.equal(error.code, TIMEOUT_CODE);
      assert.match(error.message, new RegExp(TIMEOUT_MESSAGE));
      assert.doesNotMatch(error.message, /session closed/);
      return true;
    });
    await client.close();
  });

  it("settles once when a response races the timeout and records which outcome won", async () => {
    const child = createFakeChild();
    const client = new IkunaMcpClient({
      execPath: process.execPath,
      helperPath: "/tmp/bundled/ikuna-mcp.mjs",
      requestTimeoutMs: 40,
      spawn: spawnFake(child, (message) => {
        if (message.method === "tools/call" && typeof message.id === "number") {
          child.stdout.write(
            `${JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { structuredContent: { ikunas: [] } } })}\n`,
          );
          return false;
        }
        return true;
      }),
    });
    let settlements = 0;
    let winner: "response" | "timeout" | undefined;
    const result = await client.listIkunas().then(
      (value) => {
        settlements += 1;
        winner = "response";
        return value;
      },
      (error: Error & { code?: string }) => {
        settlements += 1;
        winner = "timeout";
        assert.equal(error.code, TIMEOUT_CODE);
        throw error;
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(settlements, 1);
    assert.equal(winner, "response");
    assert.deepEqual(result.ikunas, []);
    await client.close();
  });

  it("errors if the bundled helper is not readable", async () => {
    const client = new IkunaMcpClient({
      helperPath: "/tmp/missing-ikuna-mcp-276f.mjs",
    });
    await assert.rejects(client.listIkunas(), (error: Error & { code?: string }) => {
      assert.equal(error.message, HELPER_MISSING_MESSAGE);
      assert.equal(error.code, HELPER_MISSING_CODE);
      return true;
    });
  });
});
