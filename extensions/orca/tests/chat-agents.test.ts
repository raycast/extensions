import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";

import type { OrcaTerminal, OrcaWorktree } from "../src/orca.ts";
import {
  buildSections,
  canMarkAsRead,
  filterRows,
  focusArgs,
  isUnseen,
  mergeAgents,
  summarize,
} from "../src/orca.ts";

/**
 * Snapshots shaped like a real Orca's when every agent runs as an Orca chat:
 * `terminal list` has only a plain shell, and `worktree ps` reports the chats
 * with an `orca_session_id:` address and no terminal behind them.
 */
function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(`tests/fixtures/${name}.json`, "utf8")).result;
}

const terminals = fixture<{ terminals: OrcaTerminal[] }>(
  "terminal-list-chat",
).terminals;
const worktrees = fixture<{ worktrees: OrcaWorktree[] }>(
  "worktree-ps-chat",
).worktrees;

const VAT = "orca_session_id:c0ffee00-0001-4000-8000-000000000001";
const CHECKS = "orca_session_id:c0ffee00-0002-4000-8000-000000000002";
const LANDING = "orca_session_id:c0ffee00-0003-4000-8000-000000000003";

test("a chat agent with no terminal gets a row of its own", () => {
  const rows = mergeAgents(terminals, worktrees);
  const chat = rows.find((row) => row.handle === VAT);

  assert.ok(chat);
  assert.equal(chat.chat, true);
  assert.equal(chat.worktreePath, "/Users/you/orca/workspaces/api/fix-vat");
  assert.equal(
    chat.worktreeId,
    "repo-api::/Users/you/orca/workspaces/api/fix-vat",
  );
  assert.equal(chat.branch, "refs/heads/you/fix-vat");
  assert.equal(chat.agentIdentity, "claude");
  assert.equal(chat.title, "VAT rounding");
  assert.equal(chat.state, "waiting");
  assert.equal(chat.toolName, "AskUserQuestion");
  assert.equal(chat.stateStartedAt, 1700000100000);
  assert.equal(chat.prompt, "Fix the VAT rounding in checkout");
  assert.equal(chat.lastAssistantMessage, "Which rounding mode do you want?");
  assert.equal(chat.orcaSessionId, "c0ffee00-0001-4000-8000-000000000001");
  assert.equal(chat.lastOutputAt, 1700000150000);
  assert.equal(chat.connected, true);
});

test("terminal rows come first and stay as they were; chats follow", () => {
  const rows = mergeAgents(terminals, worktrees);

  assert.deepEqual(
    rows.map((row) => row.handle),
    ["term_shell-1", VAT, CHECKS, LANDING],
  );
  assert.equal("chat" in rows[0], false);
});

test("a chat with no conversation name takes the title Orca shows for it", () => {
  const checks = mergeAgents(terminals, worktrees).find(
    (row) => row.handle === CHECKS,
  );

  assert.equal(checks?.title, "Daily checks");
});

test("a chat is unread by its own flag, not by its worktree's", () => {
  const rows = mergeAgents(terminals, worktrees);
  const byHandle = (handle: string) =>
    rows.find((row) => row.handle === handle);

  // Both sit in a worktree Orca marks unread; only the checks chat is new.
  assert.equal(byHandle(CHECKS)?.unread, true);
  assert.equal(byHandle(VAT)?.unread, false);
  assert.equal(isUnseen(byHandle(CHECKS)!), true);
  // Its worktree is unread too, but the chat itself was seen.
  assert.equal(isUnseen(byHandle(LANDING)!), false);
});

test("a chat another agent started is listed too: it is a chat of its own", () => {
  const rows = filterRows(mergeAgents(terminals, worktrees), "all", "codex");

  assert.deepEqual(
    rows.map((row) => row.handle),
    [LANDING],
  );
});

test("the default All Agents filter keeps chat agents", () => {
  const rows = filterRows(
    mergeAgents(terminals, worktrees),
    "all",
    "all-agents",
  );

  assert.deepEqual(
    rows.map((row) => row.handle),
    [VAT, CHECKS, LANDING],
  );
});

test("a chat agent that waits leads the list", () => {
  const rows = filterRows(
    mergeAgents(terminals, worktrees),
    "all",
    "all-agents",
  );
  const [first, second] = buildSections(rows);

  assert.equal(first.kind, "waiting");
  assert.deepEqual(
    first.items.map((row) => row.handle),
    [VAT],
  );
  assert.equal(second.kind, "unseen");
  assert.deepEqual(
    second.items.map((row) => row.handle),
    [CHECKS],
  );
});

test("Show Waiting Agents names a chat agent that waits", () => {
  const rows = filterRows(
    mergeAgents(terminals, worktrees),
    "all",
    "all-agents",
  );

  assert.equal(summarize(rows, "sessions"), "❓ fix-vat: VAT rounding");
  assert.equal(summarize(rows, "counts"), "1 waiting · 1 done");
});

test("only a terminal row can be marked as read: a chat's dot is not the worktree's", () => {
  const chat = mergeAgents(terminals, worktrees).find(
    (row) => row.handle === CHECKS,
  )!;

  assert.equal(chat.unread, true);
  assert.equal(canMarkAsRead(chat), false);
  assert.equal(canMarkAsRead({ ...chat, chat: undefined }), true);
  assert.equal(
    canMarkAsRead({ ...chat, chat: undefined, unread: false }),
    false,
  );
});

test("a chat in a git worktree opens its worktree", () => {
  const chat = mergeAgents(terminals, worktrees).find(
    (row) => row.handle === VAT,
  )!;

  assert.deepEqual(focusArgs(chat), [
    "worktree",
    "activate",
    "--worktree",
    "id:repo-api::/Users/you/orca/workspaces/api/fix-vat",
    "--json",
  ]);
});

test("a bot's chat opens by its session: Orca cannot activate a folder", () => {
  const folder: OrcaWorktree = {
    ...worktrees[0],
    worktreeId: "folder:f01de400-0000-4000-8000-000000000001",
    path: "/Users/you/.orca/bots/ranger",
    bot: "ranger",
    botHome: true,
  };
  const [botChat] = mergeAgents([], [folder]);
  const [plainChat] = mergeAgents([], [
    { ...folder, bot: undefined, botHome: undefined },
  ]);

  assert.deepEqual(focusArgs(botChat), [
    "bot",
    "chats",
    "open",
    "c0ffee00-0001-4000-8000-000000000001",
    "--bot",
    "ranger",
    "--focus",
    "--json",
  ]);
  assert.equal(focusArgs(plainChat), null);
});

test("a chat in a git worktree a bot owns still opens the worktree", () => {
  const [chat] = mergeAgents([], [{ ...worktrees[0], bot: "ranger" }]);

  assert.deepEqual(focusArgs(chat)?.slice(0, 2), ["worktree", "activate"]);
});
