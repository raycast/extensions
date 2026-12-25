import assert from "node:assert/strict";
import { test } from "node:test";
import { jumpToWaiting } from "../src/jump.ts";

function fixture(states, { clients = 1, recheck } = {}) {
  const actions = [];
  const json = (body) => ({ stdout: JSON.stringify(body) });
  const blocks = states.map((state, index) => ({
    block_id: String(index), window_id: "window", host_id: "local", flavor: "com.superlogical.terminal.shell",
  }));
  let scan = 0;
  const run = async (_file, [, ...args]) => {
    if (args[0] === "whoami") return json({ host_id: "local" });
    if (args[0] === "ls") {
      scan++;
      return json({ sessions: [{ session_id: "session" }] });
    }
    if (args[0] === "client") {
      return json({ clients: Array.from({ length: clients }, (_, i) => ({
        info: { kind: "app" }, principal: { transport: "unix" }, client_id: "gui-" + i,
      })) });
    }
    if (args[1] === "ls") return json({ blocks });
    if (args[6] === "process") return json({ foreground: { pid: 42, name: "codex" } });
    if (args[6] === "program_status") {
      const state = scan === 1 ? states[args[5]] : recheck ?? states[args[5]];
      if (state === "unavailable") throw Object.assign(new Error(), { code: 1 });
      const waiting = state === "permission" || state === "question";
      return json({ records: [{ owner: { pid: 42 }, state: waiting ? "blocked" : state, kind: waiting ? state : null }] });
    }
    actions.push(args.join(" "));
    return { stdout: "" };
  };
  return { run, actions };
}

test("a single waiting agent is rechecked and focused", async () => {
  const { run, actions } = fixture(["done", "question"]);
  assert.deepEqual(await jumpToWaiting(run), { status: "focused" });
  assert.deepEqual(actions, [
    "block focus -s session -w window 1",
    "-C gui-0 do session.select session_id=session window_id=window",
  ]);
});

for (const [states, options, expected] of [
  [["working"], {}, { status: "none" }],
  [["permission", "question"], {}, { status: "list", context: { waitingOnly: true } }],
  [["question"], { clients: 2 }, { status: "list", context: { waitingOnly: true, blockId: "0" } }],
  [["question"], { recheck: "done" }, { status: "resolved" }],
]) {
  test("no automatic focus for " + JSON.stringify(expected), async () => {
    const { run, actions } = fixture(states, options);
    assert.deepEqual(await jumpToWaiting(run), expected);
    assert.deepEqual(actions, []);
  });
}

test("failed status collection is distinct from no wait and from resolution", async () => {
  for (const states of [["unavailable"], ["question", "unavailable"], ["question"]]) {
    const { run, actions } = fixture(states, { recheck: "unavailable" });
    await assert.rejects(jumpToWaiting(run), /unavailable/i);
    assert.deepEqual(actions, []);
  }
});
