import assert from "node:assert/strict";
import { test } from "node:test";
import { focusAgent } from "../src/focus.ts";

const target = {
  sessionId: "other", session: "Project", windowId: "tab", blockId: "right",
  block: "Build", pid: 42, name: "Codex", state: "working",
};
const app = {
  client_id: "first-gui", principal: { transport: "unix" },
  info: { kind: "app", label: "Mac" }, session_ids: ["other"],
};
const second = { ...app, client_id: "second-gui" };
const pane = { host_id: "local", window_id: "tab", block_id: "right", label: "Build", flavor: "com.superlogical.terminal.shell" };

function fixture(clients = [app], overrides = {}) {
  const actions = [];
  const replies = {
    "client ls --json --short=false": { clients },
    "whoami --json": { host_id: "local" },
    "ls --json --short=false": { sessions: [{ session_id: "other", label: "Project" }] },
    "block ls -s other --short=false --json": { blocks: [{ ...pane, block_id: "left" }, pane] },
    "block call -s other -b left process": { foreground: { name: "codex", pid: 17 } },
    "block call -s other -b left program_status": { records: [] },
    "block call -s other -b right process": { foreground: { name: "codex", pid: 42 } },
    "block call -s other -b right program_status": { records: [{ owner: { pid: 42 }, state: "working" }] },
    ...overrides,
  };
  const run = async (_file, [flag, ...args]) => {
    assert.equal(flag, "--autostart=false");
    const command = args.join(" ");
    if (command in replies) return { stdout: JSON.stringify(replies[command]) };
    actions.push(command);
    return { stdout: "" };
  };
  return { run, actions };
}

test("focuses the selected split pane and selects its tab on the attached local GUI", async () => {
  const { run, actions } = fixture([{ ...second, session_ids: ["elsewhere"] }, app]);
  assert.deepEqual(await focusAgent(target, undefined, run), { status: "focused" });
  assert.deepEqual(actions, [
    "block focus -s other -w tab right",
    "-C first-gui do session.select session_id=other window_id=tab",
  ]);
});

test("no local GUI means no focus changes", async () => {
  const { run, actions } = fixture([
    { ...app, info: { kind: "cli" } }, { ...app, principal: { transport: "tcp" } }, { info: null },
  ]);
  await assert.rejects(focusAgent(target, undefined, run), /local rex/i);
  assert.deepEqual(actions, []);
});

test("multiple GUIs require explicit selection by ID even with identical labels", async () => {
  const { run, actions } = fixture([app, second]);
  assert.deepEqual(await focusAgent(target, undefined, run), {
    status: "choose", clients: [{ id: "first-gui", label: "Mac" }, { id: "second-gui", label: "Mac" }],
  });
  assert.deepEqual(actions, []);
  await focusAgent(target, "second-gui", run);
  assert.match(actions.at(-1), /-C second-gui /);
});

test("falls back to a single local GUI if no GUI is attached", async () => {
  const { run, actions } = fixture([{ ...app, session_ids: [] }]);
  await focusAgent(target, undefined, run);
  assert.match(actions.at(-1), /-C first-gui /);
});

test("never substitutes another GUI for a missing selection", async () => {
  const { run, actions } = fixture();
  await assert.rejects(focusAgent(target, "second-gui", run), /unavailable/i);
  assert.deepEqual(actions, []);
});

for (const change of [{ blockId: "gone" }, { windowId: "moved" }, { pid: 55 }, { state: "done" }]) {
  test("refuses changed target " + JSON.stringify(change), async () => {
    const { run, actions } = fixture();
    await assert.rejects(focusAgent({ ...target, ...change }, undefined, run), /changed/i);
    assert.deepEqual(actions, []);
  });
}
