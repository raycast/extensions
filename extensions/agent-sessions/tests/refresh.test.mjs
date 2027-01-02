import assert from "node:assert/strict";
import { test } from "node:test";
import { initialLoadPending, readLocalState } from "../src/refresh.ts";

test("a background snapshot waits for local, cloud and failed readers", () => {
  const providers = ["devin", "linear"];
  const cloud = { devin: { sessions: [] } };
  assert(initialLoadPending(false, providers, cloud));
  cloud.linear = { sessions: [], warning: "offline" };
  assert(initialLoadPending(true, providers, cloud));
  assert(!initialLoadPending(false, providers, cloud));
});

test("local failures leave the stored settings available for cloud results", async () => {
  const stored = { "unread-results-since": 1, "read-result:devin:demo": 10 };
  for (const collect of [
    async () => {
      throw new Error("timeout");
    },
    async () => "invalid",
  ]) {
    const result = await readLocalState(collect, async () => stored);
    assert(result.error);
    assert.equal(result.data, undefined);
    assert.deepEqual(result.stored, stored);
  }
  const result = await readLocalState(
    async () => '{"sessions":[]}',
    async () => stored,
  );
  assert.equal(result.error, undefined);
  assert.deepEqual(result.data.sessions, []);
});
