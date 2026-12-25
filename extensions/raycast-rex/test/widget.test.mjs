import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { agentIcon } from "../src/agent-icon.ts";
import { monitor, widgetRows } from "../src/monitor.ts";

const normal = Array.from({ length: 12 }, (_, i) => ({ blockId: "work" + i, state: "working" }));
const waiting = { blockId: "wait", state: "approval" };

test("waiting agents survive the 12 row limit, and actions follow the original pane after a reorder", async () => {
  const clicks = [];
  const rows = widgetRows([...normal, waiting], (agent) => clicks.push(agent.blockId), "assets");
  assert.equal(rows.length, 12);
  assert.equal(rows[0].id, waiting.blockId);
  const resolved = widgetRows([...normal, { ...waiting, state: "done" }], () => {}, "assets");
  assert.equal(resolved[0].id, normal[0].blockId);
  await rows[0].focus();
  assert.deepEqual(clicks, [waiting.blockId]);
});

test("a refresh failure clears waiting rows and the next refresh recovers", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const snapshots = [];
  let calls = 0;
  const stop = monitor((snapshot) => snapshots.push(snapshot), async () => {
    calls++;
    if (calls === 2) throw new Error("Disconnected");
    return calls === 1 ? [waiting] : [];
  });
  await setImmediate();
  t.mock.timers.tick(60000);
  await setImmediate();
  t.mock.timers.tick(60000);
  await setImmediate();
  assert.deepEqual(snapshots, [
    { status: "ready", agents: [waiting] },
    { status: "failed", message: "Disconnected" },
    { status: "ready", agents: [] },
  ]);
  stop();
  t.mock.timers.tick(60000);
  await setImmediate();
  assert.equal(calls, 3);
});

test("pending refreshes never overlap or publish after cleanup, even on restart", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const snapshots = [];
  const pending = Promise.withResolvers();
  let calls = 0;
  const stop = monitor((snapshot) => snapshots.push(snapshot), () => {
    calls++;
    return pending.promise;
  });
  t.mock.timers.tick(60000);
  assert.equal(calls, 1);
  stop();
  const stopAgain = monitor((snapshot) => snapshots.push(snapshot), async () => []);
  pending.resolve([waiting]);
  await setImmediate();
  stopAgain();
  assert.deepEqual(snapshots, [{ status: "ready", agents: [] }]);
});

test("compact rows distinguish agents, requests and duplicate destinations", () => {
  const agents = ["Codex", "Claude Code", "Pi", "Codex"].map((name, i) => ({
    name, session: "tools", block: "pane " + i, blockId: "block:abcd000" + i,
    state: ["approval", "reply", "working", "done"][i],
  }));
  const rows = widgetRows(agents, () => {}, "assets");
  assert.deepEqual(rows.map(row => row.title), ["0000 tools", "tools", "tools", "0003 tools"]);
  assert.deepEqual(rows.map(row => row.label), ["Approval", "Reply", "Working", "Done"]);
  assert.deepEqual(rows.map(row => row.icon), agents.map(agent => agentIcon(agent.name, "assets")));
  assert.equal(rows[0].tooltip, "Codex · tools / pane 0 · block:abcd0000");
});
