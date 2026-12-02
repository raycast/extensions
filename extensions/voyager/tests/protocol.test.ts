import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeResponse,
  encodeRequest,
  parseCatalog,
  parseFolderPage,
  parseHello,
  parseLocations,
  parseOpenResult,
} from "../src/lib/voyager/protocol.ts";

test("requests are one JSON line ending in LF and omit undefined values", () => {
  const line = encodeRequest("folder.list", "id-1", { path: "/a", cursor: undefined });
  assert.ok(line.endsWith("\n"));
  assert.equal(line.indexOf("\n"), line.length - 1);
  assert.deepEqual(JSON.parse(line), { protocol_version: 2, request_id: "id-1", type: "folder.list", path: "/a" });
});

test("splits common envelope fields from the body", () => {
  const decoded = decodeResponse(
    JSON.stringify({
      protocol_version: 2,
      request_id: "r",
      instance_id: "i",
      status: "error",
      error: { code: "open_failed", retryable: false },
      extra: 1,
    }),
  );
  assert.ok(decoded.ok);
  assert.equal(decoded.envelope.status, "error");
  assert.deepEqual(decoded.envelope.error, { code: "open_failed", retryable: false });
  assert.deepEqual(decoded.envelope.body, { extra: 1 });
});

test("malformed responses fail", () => {
  assert.equal(decodeResponse("not json").ok, false);
  assert.equal(decodeResponse("[]").ok, false);
  assert.equal(decodeResponse(JSON.stringify({ protocol_version: 2, request_id: "r", status: "weird" })).ok, false);
  assert.equal(decodeResponse(JSON.stringify({ request_id: "r", status: "ok" })).ok, false);
});

test("hello parsing", () => {
  // Decode one real app response line into an envelope, then read hello. protocol_version is a common envelope field.
  const decoded = decodeResponse(
    JSON.stringify({
      app_version: "0.13.1",
      instance_id: "i",
      protocol_version: 2,
      request_id: "r",
      requests: ["hello", "folder.list"],
      status: "ok",
    }),
  );
  assert.ok(decoded.ok);
  assert.deepEqual(parseHello(decoded.envelope), {
    appVersion: "0.13.1",
    protocolVersion: 2,
    requests: ["hello", "folder.list"],
  });
  const envelope = decoded.envelope;
  assert.equal(parseHello({ ...envelope, body: { app_version: "1", requests: [1] } }), undefined);
  assert.equal(parseHello({ ...envelope, body: { app_version: "1" } }), undefined);
});

test("pinned tab catalog parsing", () => {
  const items = parseCatalog({
    items: [
      {
        target_token: "t1",
        title: "Docs",
        kind: "folder",
        location_name: "Docs",
        group: { id: "g", title: "Work" },
      },
      { target_token: "t2", title: "Chat", kind: "chat" },
    ],
  });
  assert.deepEqual(items, [
    {
      targetToken: "t1",
      title: "Docs",
      kind: "folder",
      locationName: "Docs",
      group: { id: "g", title: "Work" },
      path: undefined,
    },
    { targetToken: "t2", title: "Chat", kind: "chat", locationName: undefined, group: undefined, path: undefined },
  ]);
  assert.equal(parseCatalog({ items: [{ target_token: "t", title: "x", kind: "bogus" }] }), undefined);
  assert.equal(parseCatalog({}), undefined);
});

test("folder page and cursor parsing", () => {
  const page = parseFolderPage({
    items: [
      {
        name: "a.txt",
        path: "/a.txt",
        kind: "file",
        size: 3,
        modified_at: "2026-01-01T00:00:00Z",
        is_hidden: false,
      },
    ],
    cursor: "next",
  });
  assert.equal(page?.cursor, "next");
  assert.equal(page?.items[0]?.size, 3);
  assert.equal(parseFolderPage({ items: [] })?.cursor, undefined);
  assert.equal(parseFolderPage({ items: [{ name: "x" }] }), undefined);
});

test("location list and open result parsing", () => {
  assert.deepEqual(parseLocations({ items: [{ name: "Home", path: "/Users/x", kind: "home" }] }), [
    { name: "Home", path: "/Users/x", kind: "home" },
  ]);
  assert.deepEqual(
    parseLocations({
      items: [
        { name: "Trash", path: "/Users/x/.Trash", kind: "folder", icon_png: "iVBORw0KGgo=" },
        { name: "Disk", path: "/Volumes/Disk", kind: "volume", icon_png: "invalid" },
      ],
    }),
    [
      { name: "Trash", path: "/Users/x/.Trash", kind: "folder", icon: "data:image/png;base64,iVBORw0KGgo=" },
      { name: "Disk", path: "/Volumes/Disk", kind: "volume" },
    ],
  );
  assert.equal(parseLocations({ items: [{ name: "x", path: "/", kind: "cloud" }] }), undefined);
  assert.equal(parseOpenResult({ result: "target_missing" }), "target_missing");
  assert.equal(parseOpenResult({ result: "other" }), undefined);
});
