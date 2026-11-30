import assert from "node:assert/strict";
import { test } from "node:test";
import { createActionGate } from "./actions";

test("runs actions one at a time and ignores a snapshot invalidated while waiting", async () => {
  const gate = createActionGate();
  const order: string[] = [];
  let releaseFirst: () => void = () => undefined;
  const firstStarted = new Promise<void>((resolve) => {
    void gate.run(async (token) => {
      order.push("first-start");
      resolve();
      await new Promise<void>((release) => {
        releaseFirst = release;
      });
      order.push(gate.isCurrent(token) ? "first-current" : "first-stale");
    });
  });

  const second = gate.run(async (token) => {
    order.push(gate.isCurrent(token) ? "second-current" : "second-stale");
  });

  await firstStarted;
  gate.invalidate();
  releaseFirst();
  await second;
  assert.deepEqual(order, ["first-start", "first-stale", "second-stale"]);
});

test("a new action after invalidation observes the new token", async () => {
  const gate = createActionGate();
  gate.invalidate();
  let seen = -1;
  await gate.run((token) => {
    seen = token;
    assert.equal(gate.isCurrent(token), true);
    return Promise.resolve();
  });
  assert.equal(seen > 0, true);
});
