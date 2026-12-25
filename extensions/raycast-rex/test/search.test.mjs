import assert from "node:assert/strict";
import { test } from "node:test";
import { searchAgents } from "../src/search.ts";
import { focusAgent } from "../src/focus.ts";

const first = {
  name: "Codex", session: "Rex Work", block: "Compile", state: "reply",
  sessionId: "sid-123", windowId: "tab-456", blockId: "block-left", pid: 12,
};
const second = { ...first, blockId: "block-right", state: "working", pid: 34 };
const other = {
  ...first, session: "Docs", block: "Review", name: "Claude Code", sessionId: "sid-789",
  windowId: "tab-789", blockId: "docs", state: "approval",
};

test("search matches agent, session, pane and complete or partial IDs across fields", () => {
  for (const query of [" coDEX   compile ", "rex WORK", "sid-123", "456", "BLOCK-"]) {
    assert.deepEqual(searchAgents([first, second, other], query).visible, [first, second]);
  }
  assert.deepEqual(searchAgents([first, second, other], "   ").visible, [first, second, other]);
});

test("waiting-only search never returns a working agent, even by ID", () => {
  assert.deepEqual(searchAgents([first, second, other], "Codex", true).visible, [first]);
  assert.deepEqual(searchAgents([first, second], "right", true).visible, []);
  assert.equal(searchAgents([second], "right", true).unmatched, false);
});

test("no matches clears the selection and differs from an empty collection", () => {
  assert.deepEqual(searchAgents([first], "absent", false, first.blockId), {
    visible: [], selectedItemId: undefined, unmatched: true,
  });
  assert.equal(searchAgents([], "absent").unmatched, false);
});

test("selection follows the matching pane, never an index or duplicate name after refresh", async () => {
  const selected = searchAgents([first, second], "codex", false, second.blockId);
  assert.equal(selected.selectedItemId, second.blockId);
  assert.equal(searchAgents([second, first], "codex", false, second.blockId).selectedItemId, second.blockId);
  assert.equal(searchAgents([first], "codex", false, second.blockId).selectedItemId, undefined);

  const agent = selected.visible.find((entry) => entry.blockId === selected.selectedItemId);
  const actions = [];
  await assert.rejects(focusAgent(agent, undefined, async (_file, [, ...args]) => {
    if (args[0] === "client") return { stdout: JSON.stringify({ clients: [
      { info: { kind: "app" }, principal: { transport: "unix" }, client_id: "gui" },
    ] }) };
    if (args[0] === "whoami") return { stdout: JSON.stringify({ host_id: "local" }) };
    if (args[0] === "ls") return { stdout: JSON.stringify({ sessions: [{ session_id: first.sessionId }] }) };
    if (args[1] === "ls") return { stdout: JSON.stringify({ blocks: [
      { block_id: first.blockId, host_id: "local", flavor: "com.superlogical.terminal.shell" },
    ] }) };
    actions.push(args);
    return { stdout: "" };
  }), /changed/i);
  assert.deepEqual(actions, []);
});
