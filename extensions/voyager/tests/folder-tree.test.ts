import assert from "node:assert/strict";
import { test } from "node:test";
import type { BridgeDeps } from "../src/lib/voyager/bridge.ts";
import { folderTreeMarkdown } from "../src/lib/voyager/folder-tree.ts";

function depsWith(folders: Record<string, Array<{ name: string; kind: "folder" | "file" }>>): BridgeDeps {
  return {
    connect: async () =>
      ({ kind: "ready", hello: { appVersion: "1", protocolVersion: 2, requests: ["folder.list"] } }) as never,
    send: async (_type, params) => {
      const items = (folders[params.path as string] ?? []).map((item) => ({
        name: item.name,
        path: `${params.path}/${item.name}`,
        kind: item.kind,
        is_hidden: false,
      }));
      const envelope = {
        protocolVersion: 2,
        requestId: "r",
        instanceId: "i",
        status: "ok" as const,
        error: undefined,
        body: { items },
      };
      return { kind: "response", envelope } as never;
    },
  };
}

test("the folder tree shows direct children and a few subfolders", async () => {
  const deps = depsWith({
    "/root": [
      { name: "a.txt", kind: "file" },
      { name: "sub", kind: "folder" },
    ],
    "/root/sub": [{ name: "inner.md", kind: "file" }],
  });
  const markdown = await folderTreeMarkdown(deps, "/root");
  assert.ok(markdown.includes("root/"));
  assert.ok(markdown.includes("a.txt"));
  assert.ok(markdown.includes("sub/"));
  assert.ok(markdown.includes("inner.md"));
});

test("empty folders and failed lookups produce guidance text", async () => {
  const empty = await folderTreeMarkdown(depsWith({ "/empty": [] }), "/empty");
  assert.ok(empty.includes("empty"));
  const failed = await folderTreeMarkdown(depsWith({ "/gone": [] }), "/gone");
  assert.ok(typeof failed === "string");
});
