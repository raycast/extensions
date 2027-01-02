import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import test from "node:test";
import { LokiiClientError, probeLokiiSocket, queryLokiiSocket, resolveSocketPath } from "../src/lib/socket-client";

async function withMockSocketServer(
  handler: (socket: net.Socket, rawRequest: string) => void,
  fn: (sockPath: string) => Promise<void>,
): Promise<void> {
  // Keep path short for macOS AF_UNIX sun_path limit (104 bytes).
  const dir = path.join("/tmp", `lokii-rc-${crypto.randomBytes(4).toString("hex")}`);
  fs.mkdirSync(dir, { recursive: true });
  const sockPath = path.join(dir, "q.sock");

  const server = net.createServer((socket) => {
    let buf = "";
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      const idx = buf.indexOf("\n");
      if (idx >= 0) {
        handler(socket, buf.slice(0, idx));
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(sockPath, () => resolve());
  });

  try {
    await fn(sockPath);
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("resolveSocketPath respects configured override, LOKII_CONFIG_DIR, and default path", () => {
  assert.equal(resolveSocketPath(" ~/custom/my.sock ", {}, "/Users/alice"), "/Users/alice/custom/my.sock");
  assert.equal(resolveSocketPath("/var/run/lokii.sock", {}, "/Users/alice"), "/var/run/lokii.sock");
  assert.equal(
    resolveSocketPath("", { LOKII_CONFIG_DIR: "/Users/alice/.lokii-test" }, "/Users/alice"),
    "/Users/alice/.lokii-test/query.sock",
  );
  assert.equal(resolveSocketPath("", {}, "/Users/alice"), "/Users/alice/.config/lokii/query.sock");
});

test("queryLokiiSocket sends single-line JSON request and decodes normalized page", async () => {
  let receivedJson: Record<string, unknown> | undefined;

  await withMockSocketServer(
    (socket, rawRequest) => {
      receivedJson = JSON.parse(rawRequest) as Record<string, unknown>;
      const payload = {
        results: [
          {
            name: "Safari.app",
            path: "/Applications/Safari.app",
            isDir: true,
            size: 0,
            modified: 1798860000,
            createdAt: 1798850000,
            extension: "",
          },
          {
            name: "backup.dmg",
            path: "/Volumes/USB/backup.dmg",
            isDir: false,
            size: 4096,
            modified: 1798860010,
            createdAt: 1798850010,
            extension: "dmg",
          },
        ],
        offline_indices: [1],
        display_names: { "0": "Safari浏览器" },
        has_more: true,
        next_cursor: "next-page-token",
        truncated: false,
      };
      socket.end(`${JSON.stringify(payload)}\n`);
    },
    async (sockPath) => {
      const page = await queryLokiiSocket(
        { q: "safari", limit: 50, sort: "relevance", include_offline: true },
        { socketPath: sockPath },
      );

      assert.deepEqual(receivedJson, {
        q: "safari",
        limit: 50,
        sort: "relevance",
        include_offline: true,
      });
      assert.equal(page.items.length, 2);
      assert.equal(page.items[0].displayName, "Safari浏览器");
      assert.equal(page.items[0].isOffline, false);
      assert.equal(page.items[1].isOffline, true);
      assert.equal(page.hasMore, true);
      assert.equal(page.nextCursor, "next-page-token");
    },
  );
});

test("queryLokiiSocket classifies server error payload as PROTOCOL_ERROR", async () => {
  await withMockSocketServer(
    (socket) => {
      socket.end(`${JSON.stringify({ results: [], error: "invalid regex syntax" })}\n`);
    },
    async (sockPath) => {
      await assert.rejects(
        () => queryLokiiSocket({ q: "/[/" }, { socketPath: sockPath }),
        (err: unknown) => err instanceof LokiiClientError && err.code === "PROTOCOL_ERROR" && err.message.includes("invalid regex"),
      );
    },
  );
});

test("queryLokiiSocket classifies missing socket as NOT_RUNNING and probeLokiiSocket returns false", async () => {
  const missingSock = `/tmp/lokii-missing-${crypto.randomBytes(4).toString("hex")}.sock`;
  assert.equal(await probeLokiiSocket({ socketPath: missingSock, timeoutMs: 200 }), false);

  await assert.rejects(
    () => queryLokiiSocket({ q: "test" }, { socketPath: missingSock }),
    (err: unknown) => err instanceof LokiiClientError && err.code === "NOT_RUNNING",
  );
});

test("probeLokiiSocket returns true against reachable mock socket", async () => {
  await withMockSocketServer(
    (socket) => {
      socket.end();
    },
    async (sockPath) => {
      assert.equal(await probeLokiiSocket({ socketPath: sockPath, timeoutMs: 300 }), true);
    },
  );
});

test("queryLokiiSocket rejects with TIMEOUT when server stalls", async () => {
  await withMockSocketServer(
    () => {
      // Intentionally keep socket open without responding.
    },
    async (sockPath) => {
      await assert.rejects(
        () => queryLokiiSocket({ q: "slow" }, { socketPath: sockPath, timeoutMs: 80 }),
        (err: unknown) => err instanceof LokiiClientError && err.code === "TIMEOUT",
      );
    },
  );
});

test("queryLokiiSocket rejects with ABORTED when AbortController aborts", async () => {
  await withMockSocketServer(
    () => {
      // Intentionally stall until client aborts.
    },
    async (sockPath) => {
      const controller = new AbortController();
      const promise = queryLokiiSocket({ q: "cancel" }, { socketPath: sockPath, signal: controller.signal, timeoutMs: 2000 });
      setTimeout(() => controller.abort(), 20);
      await assert.rejects(
        () => promise,
        (err: unknown) => err instanceof LokiiClientError && err.code === "ABORTED",
      );
    },
  );
});
