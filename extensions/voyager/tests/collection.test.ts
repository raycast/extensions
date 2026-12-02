import assert from "node:assert/strict";
import { test } from "node:test";
import type { BridgeDeps } from "../src/lib/voyager/bridge.ts";
import {
  appendCollectionPage,
  loadCollectionPage,
  refreshCollectionPage,
  shouldApplyCollectionRefresh,
} from "../src/lib/voyager/collection.ts";
import { decodeResponse, type RequestParams, type RequestType } from "../src/lib/voyager/protocol.ts";

function fixture(body: object, requests = ["hello", "work_catalog.list", "work_item.open", "collection.list_entries"]) {
  const sent: [RequestType, RequestParams][] = [];
  const deps: BridgeDeps = {
    connect: async () => ({ kind: "ready", hello: { appVersion: "0.14", protocolVersion: 2, requests } }),
    send: async (type, params) => {
      sent.push([type, params]);
      const reply = decodeResponse(
        JSON.stringify({ status: "ok", protocol_version: 2, request_id: "r", instance_id: "i", ...body }),
      );
      assert.ok(reply.ok);
      return { kind: "response", envelope: reply.envelope };
    },
  };
  return { deps, sent };
}

function item(name: string) {
  return { name, path: `/tmp/${name}`, kind: "file", is_hidden: false };
}

test("the results view requests a token and follows cursors in Voyager order", async () => {
  const first = fixture({ items: [item("manual.pdf"), item("search-result.txt")], cursor: "next" });
  const firstPage = await loadCollectionPage(first.deps, "pin");
  assert.equal(firstPage.kind, "ok");
  assert.deepEqual(first.sent, [["collection.list_entries", { target_token: "pin", cursor: undefined }]]);
  const second = fixture({ items: [item("another-result.txt")] });
  const nextPage = await loadCollectionPage(second.deps, "pin", firstPage.value.cursor);
  assert.deepEqual(second.sent, [["collection.list_entries", { target_token: "pin", cursor: "next" }]]);
  const merged = appendCollectionPage(firstPage.value, nextPage);
  assert.equal(merged.kind, "ok");
  assert.deepEqual(
    merged.value.items.map(({ name }) => name),
    ["manual.pdf", "search-result.txt", "another-result.txt"],
  );
  assert.equal(merged.value.cursor, undefined);
});

test("an old app still advertises explicit opening while only the results page needs an update", async () => {
  const old = fixture({}, ["hello", "work_catalog.list", "work_item.open"]);
  assert.deepEqual(await loadCollectionPage(old.deps, "pin"), { kind: "update_app" });
  assert.deepEqual(old.sent, []);
});

test("empty, removed, and inaccessible collections remain distinct", async () => {
  const empty = fixture({ status: "empty" });
  assert.deepEqual(await loadCollectionPage(empty.deps, "pin"), { kind: "empty" });
  const missing = fixture({ status: "error", error: { code: "target_missing" } });
  assert.deepEqual(await loadCollectionPage(missing.deps, "pin"), { kind: "target_missing" });
  const failed = fixture({ status: "error", error: { code: "open_failed" } });
  assert.deepEqual(await loadCollectionPage(failed.deps, "pin"), { kind: "open_failed" });
  const stale = fixture({ status: "unavailable", error: { code: "core_unavailable", retryable: true } });
  assert.deepEqual(await loadCollectionPage(stale.deps, "pin"), { kind: "failed", retryable: true });
});

test("an empty, repeated or failed continuation does not leave a partial collection looking complete", async () => {
  const first = await loadCollectionPage(fixture({ items: [item("first")], cursor: "next" }).deps, "pin");
  assert.equal(first.kind, "ok");
  const repeated = await loadCollectionPage(fixture({ items: [item("second")], cursor: "next" }).deps, "pin", "next");
  const retryable = { kind: "failed", retryable: true };
  assert.deepEqual(appendCollectionPage(first.value, repeated), retryable);
  assert.deepEqual(appendCollectionPage(first.value, { kind: "empty" }), retryable);
  assert.deepEqual(appendCollectionPage(first.value, { kind: "target_missing" }), { kind: "target_missing" });
});

test("a pending refresh keeps the displayed snapshot until current results arrive", async () => {
  const initial = await loadCollectionPage(fixture({ items: [], refresh_pending: true }).deps, "pin");
  assert.equal(initial.kind, "ok");
  assert.equal(initial.value.refreshPending, true);
  const retained = await loadCollectionPage(
    fixture({ items: [item("retained")], cursor: "next", refresh_pending: true }).deps,
    "pin",
  );
  assert.equal(retained.kind, "ok");
  assert.equal(shouldApplyCollectionRefresh(initial.value, retained), true);
  assert.equal(shouldApplyCollectionRefresh(retained.value, initial), false);
  assert.equal(shouldApplyCollectionRefresh(retained.value, { kind: "failed", retryable: true }), false);
  assert.equal(shouldApplyCollectionRefresh(retained.value, { kind: "unreachable" }), false);
  assert.equal(shouldApplyCollectionRefresh(retained.value, { kind: "timed_out" }), false);
  assert.deepEqual(appendCollectionPage(retained.value, { kind: "timed_out" }), retained);
  assert.equal(shouldApplyCollectionRefresh(retained.value, { kind: "target_missing" }), true);

  const pendingNext = await loadCollectionPage(
    fixture({ items: [item("last retained")], refresh_pending: true }).deps,
    "pin",
    retained.value.cursor,
  );
  const paged = appendCollectionPage(retained.value, pendingNext);
  assert.equal(paged.kind, "ok");
  assert.equal(paged.value.refreshPending, true);
  assert.equal(shouldApplyCollectionRefresh(paged.value, { kind: "empty" }), true);
  const expiredCursor = await loadCollectionPage(
    fixture({ status: "error", error: { code: "invalid_cursor" } }).deps,
    "pin",
    retained.value.cursor,
  );
  assert.deepEqual(appendCollectionPage(retained.value, expiredCursor), retained);
});

test("a background refresh reads a new snapshot through the already displayed range", async () => {
  const first = fixture({ items: [item("fresh-first")], cursor: "fresh-next" });
  const second = fixture({ items: [item("fresh-second")], cursor: "fresh-rest" });
  const deps = {
    ...first.deps,
    send: (type: RequestType, params: RequestParams) => (params.cursor ? second : first).deps.send(type, params),
  };
  const result = await refreshCollectionPage(deps, "pin", 2);
  assert.equal(result.kind, "ok");
  assert.equal(result.value.refreshPending, undefined);
  assert.deepEqual(
    result.value.items.map(({ name }) => name),
    ["fresh-first", "fresh-second"],
  );
  assert.equal(result.value.cursor, "fresh-rest");
  assert.deepEqual(first.sent, [["collection.list_entries", { target_token: "pin", only_current: true }]]);
  assert.deepEqual(second.sent, [["collection.list_entries", { target_token: "pin", cursor: "fresh-next" }]]);
});

test("leaving the collection stops fetching additional refresh pages", async () => {
  const source = fixture({ items: [item("first")], cursor: "next" });
  const controller = new AbortController();
  const deps = {
    ...source.deps,
    send: async (type: RequestType, params: RequestParams) => {
      const response = await source.deps.send(type, params);
      controller.abort();
      return response;
    },
  };
  await refreshCollectionPage(deps, "pin", 2, controller.signal);
  assert.equal(source.sent.length, 1);
});

test("a pending refresh asks for a replacement only after current results are available", async () => {
  const source = fixture({ items: [], refresh_pending: true });
  const stillPending = await refreshCollectionPage(source.deps, "pin", 64);
  assert.equal(stillPending.kind, "ok");
  assert.equal(stillPending.value.refreshPending, true);
  assert.deepEqual(source.sent, [["collection.list_entries", { target_token: "pin", only_current: true }]]);

  const noRowsYet = fixture({ items: [item("first available")], refresh_pending: true });
  const partial = await refreshCollectionPage(noRowsYet.deps, "pin", 0);
  assert.equal(partial.kind, "ok");
  assert.equal(partial.value.items.length, 1);
  assert.deepEqual(noRowsYet.sent, [["collection.list_entries", { target_token: "pin", cursor: undefined }]]);
});
