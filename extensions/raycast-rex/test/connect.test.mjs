import assert from "node:assert/strict";
import { test } from "node:test";
import { listAgents } from "../src/rex.ts";

const block = {
  host_id: "local",
  window_id: "window",
  block_id: "pane",
  label: "Build",
  flavor: "com.superlogical.terminal.shell",
};
const fixture = {
  "whoami --json": { host_id: "local" },
  "ls --json --short=false": { sessions: [{ session_id: "sid", label: "Project" }] },
  "block ls -s sid --short=false --json": {
    blocks: [block, { ...block, host_id: "remote", block_id: "remote-pane" }],
  },
  "block call -s sid -b pane process": { foreground: { pid: 42, name: "codex" }, last_exit: null },
  "block call -s sid -b pane program_status": {
    records: [{ app: "codex", owner: { pid: 42 }, state: "working" }],
  },
};

function mockRex(overrides = {}) {
  const replies = { ...fixture, ...overrides };
  return async (file, [flag, ...args], options) => {
    assert.match(file, /^\/Applications\/Rex\.app\/.*\/rex$/);
    assert.equal(flag, "--autostart=false");
    assert.ok(options.timeout > 0);
    assert.equal(options.env.REX_BLOCK, undefined);
    assert.equal(options.env.REX_SESSION, undefined);
    assert.equal(options.env.REX_SERVER, undefined);
    const command = args.join(" ");
    assert.ok(Object.hasOwn(replies, command), command);
    return { stdout: JSON.stringify(replies[command]) };
  };
}

test("reports the local working Codex with its session and pane, skipping remote panes", async () => {
  assert.deepEqual(await listAgents(mockRex()), [
    { name: "Codex", state: "working", sessionId: "sid", session: "Project",
      windowId: "window", blockId: "pane", block: "Build", pid: 42 },
  ]);
});

test("a reachable Rex with no sessions returns no agents", async () => {
  assert.deepEqual(await listAgents(mockRex({ "ls --json --short=false": { sessions: [] } })), []);
});

test("a shell without reports is not an agent", async () => {
  assert.deepEqual(await listAgents(mockRex({
    "block call -s sid -b pane process": { foreground: { pid: 10, name: "zsh" } },
    "block call -s sid -b pane program_status": { records: [] },
  })), []);
});

for (const records of [[], [{ owner: { pid: 7 }, state: "working" }]]) {
  test("missing or unrelated reports leave Codex unknown: " + JSON.stringify(records), async () => {
    const [agent] = await listAgents(mockRex({ "block call -s sid -b pane program_status": { records } }));
    assert.equal(agent.state, "unknown");
  });
}

for (const [problem, expected] of [
  [{ code: "ENOENT" }, /not found/i],
  [{ killed: true }, /timed out/i],
  [{ code: 1 }, /connect/i],
]) {
  test("a failed Rex call reports the cause " + JSON.stringify(problem), async () => {
    await assert.rejects(listAgents(async () => { throw Object.assign(new Error("private output"), problem); }), expected);
  });
}

test("invalid JSON and missing fields do not masquerade as an empty list", async () => {
  await assert.rejects(listAgents(async () => ({ stdout: "not JSON" })), /invalid/i);
  await assert.rejects(listAgents(mockRex({ "ls --json --short=false": {} })), /invalid/i);
});

test("non-terminal blocks do not receive unsupported process calls", async () => {
  const agents = await listAgents(mockRex({
    "block ls -s sid --short=false --json": {
      blocks: [{ ...block, flavor: "custom", block_id: "custom-app" }],
    },
  }));
  assert.deepEqual(agents, []);
});
