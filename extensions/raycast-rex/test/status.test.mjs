import assert from "node:assert/strict";
import { test } from "node:test";
import { listAgents } from "../src/rex.ts";

const old = "2026-01-01T22:28:50.883627+09:00";
const blocked = { owner: { pid: 42 }, app: "codex", state: "blocked", kind: "question", updated_at: old };
function scan(panes, name = "codex") {
  const blocks = Object.keys(panes).map((block_id) => ({
    block_id, host_id: "local", flavor: "com.superlogical.terminal.shell", window_id: "tab",
  }));
  return listAgents(async (_file, [, ...args]) => {
    const [cmd, operation, , , , id, method] = args;
    const json = (value) => ({ stdout: JSON.stringify(value) });
    if (cmd === "whoami") return json({ host_id: "local" });
    if (cmd === "ls") return json({ sessions: [{ session_id: "session" }] });
    if (operation === "ls") return json({ blocks });
    const pane = panes[id];
    if (method === "process") return json({ foreground: { pid: 42, name } });
    if (typeof pane === "number") throw Object.assign(new Error(), { code: pane });
    return json({ records: pane });
  });
}

test("explicit questions and approvals precede all others without an arbitrary expiry", async () => {
  const agents = await scan({
    work: [{ ...blocked, state: "working", kind: null }],
    question: [blocked],
    idle: [],
    approval: [{ ...blocked, kind: "permission" }],
  });
  assert.deepEqual(agents.map(({ state }) => state), ["reply", "approval", "working", "unknown"]);
  assert.equal(agents[0].reportedAt, old);
});

test("ambiguous, contradictory, unrelated and unrecognized reports do not imply a wait", async () => {
  const agents = await scan({
    mixed: [blocked, { ...blocked, state: "done" }],
    unrelated: [{ ...blocked, owner: { pid: 15 } }],
    wrongApp: [{ ...blocked, app: "claude-code" }],
    conflict: [{ ...blocked, effective_app: "pi" }],
    auth: [{ ...blocked, kind: "auth" }],
    missing: [{ ...blocked, kind: null }],
    unknown: [{ ...blocked, kind: "other" }],
    broken: [{ ...blocked, updated_at: "not a date" }],
  });
  assert.equal(agents.length, 8);
  assert.ok(agents.every((agent) => agent.state === "unknown"));
});

test("a pane closing during status collection leaves remaining agents visible", async () => {
  const agents = await scan({ gone: 3, live: [blocked] });
  assert.deepEqual(agents.map((agent) => agent.blockId), ["live"]);
});

test("a failed status query is not mistaken for a closed pane", async () => {
  const agents = await scan({ failed: 1, live: [blocked] });
  assert.deepEqual(agents.map((agent) => agent.state), ["reply", "unavailable"]);
});

test("Pi can report from a node process but plain node is not an agent", async () => {
  const pi = { ...blocked, app: "pi", owner: { name: "node", pid: 42 } };
  const agents = await scan({
    active: [pi], plain: [], mismatch: [blocked], wrongOwner: [{ ...pi, owner: { name: "node", pid: 7 } }],
  }, "node");
  assert.deepEqual(agents.map(({ name, state }) => [name, state]), [["Pi", "reply"]]);
});
