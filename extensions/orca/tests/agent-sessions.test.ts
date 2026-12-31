import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";

import type { OrcaTerminal, OrcaWorktree } from "../src/orca.ts";
import { callOrca, execOrca, mergeAgents } from "../src/orca.ts";

/** Snapshots shaped like a real Orca's, one pane Orca restored among them. */
function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(`tests/fixtures/${name}.json`, "utf8")).result;
}

const terminals = fixture<{ terminals: OrcaTerminal[] }>(
  "terminal-list-restored",
).terminals;
const worktrees = fixture<{ worktrees: OrcaWorktree[] }>(
  "worktree-ps-restored",
).worktrees;

test("a live pane gets the session of its agent through the pane key", () => {
  const rows = mergeAgents(terminals, worktrees);
  const live = rows.find((row) => row.handle === "term_api-live");

  assert.equal(live?.orcaSessionId, "a1b2c3d4-0001-4000-8000-000000000001");
  assert.equal(live?.state, "working");
});

test("a restored pane finds its session by terminal handle, though its pane key misses", () => {
  const rows = mergeAgents(terminals, worktrees);
  const restored = rows.find((row) => row.handle === "term_api-restored");

  assert.equal(restored?.orcaSessionId, "a1b2c3d4-0002-4000-8000-000000000002");
  // The join on pane key is untouched: no state is invented for this pane.
  assert.equal(restored?.state, undefined);
});

test("a plain shell has no session, and the row does not even carry the field", () => {
  const shell = mergeAgents(terminals, worktrees).find(
    (row) => row.handle === "term_shell-1",
  );

  assert.ok(shell);
  assert.equal("orcaSessionId" in shell, false);
});

test("an agent that lives in no terminal, like a bot chat, adds one chat row", () => {
  const rows = mergeAgents(terminals, worktrees);

  // The restored pane's agent is found by handle, so it does not come twice.
  assert.deepEqual(
    rows.map((row) => row.handle),
    [
      "term_api-live",
      "term_api-restored",
      "term_shell-1",
      "orca_session_id:a1b2c3d4-0003-4000-8000-000000000003",
    ],
  );
  assert.deepEqual(
    rows.map((row) => row.chat ?? false),
    [false, false, false, true],
  );
});

test("a call that outlives its timeout fails without echoing the command line", async () => {
  // `exec` leaves no shell behind, so the process Node kills is the one that sleeps.
  await assert.rejects(
    execOrca("/bin/sh", ["-c", "exec sleep 5", "prompt-that-must-not-leak"], {
      timeout: 50,
    }),
    (error: Error) => {
      assert.match(error.message, /did not answer in time/);
      assert.doesNotMatch(error.message, /prompt-that-must-not-leak/);
      return true;
    },
  );
});

test("callOrca unwraps the envelope of the command it ran", async () => {
  const envelope = JSON.stringify({ ok: true, result: { entries: [] } });

  assert.deepEqual(await callOrca("/bin/echo", [envelope]), { entries: [] });
});

test("callOrca throws what Orca reported when the envelope is not ok", async () => {
  const envelope = JSON.stringify({
    ok: false,
    error: { code: "agent_no_transcript", message: "Nothing to read here." },
  });

  await assert.rejects(
    callOrca("/bin/echo", [envelope]),
    /Nothing to read here/,
  );
});
