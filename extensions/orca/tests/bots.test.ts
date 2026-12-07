import assert from "node:assert/strict";
import { after, test } from "node:test";

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Bot } from "../src/bots.ts";
import {
  botLaunchArgs,
  extractSessionId,
  parseBotList,
  readBotFolders,
  readBotFromFolder,
  sortBots,
} from "../src/bots.ts";

/** The result of `orca bot list`, shaped like a real Orca's. */
const botList = JSON.parse(
  readFileSync("tests/fixtures/bot-list.json", "utf8"),
).result;

const created: string[] = [];
after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

/** A folder of bots, each with the bot.json it was given (or none, for `null`). */
function botsDir(entries: Record<string, string | null>): string {
  const dir = mkdtempSync(join(tmpdir(), "orca-bots-"));
  created.push(dir);
  for (const [name, json] of Object.entries(entries)) {
    mkdirSync(join(dir, name));
    if (json !== null) writeFileSync(join(dir, name, "bot.json"), json);
  }
  return dir;
}

function bot(overrides: Partial<Bot>): Bot {
  return {
    id: "bot-x",
    name: "X",
    harness: "claude",
    specialty: "",
    paused: false,
    folder: "/Users/you/.orca/bots/x",
    ...overrides,
  };
}

test("bots come out of the list with their harness, pause state and folder", () => {
  const bots = parseBotList(
    botList,
    new Map([["bot-01", "/Users/you/.orca/bots/builder"]]),
  );

  assert.deepEqual(
    bots.map((b) => [b.name, b.harness, b.paused]),
    [
      ["Builder", "claude", false],
      ["Scout", "antigravity", false],
      ["Reviewer", "grok", true],
    ],
  );
  assert.equal(bots[0].folder, "/Users/you/.orca/bots/builder");
  // A bot whose folder is unknown stays listed, without one.
  assert.equal(bots[1].folder, null);
});

test("an entry with no id is not a bot", () => {
  const bots = parseBotList(
    { bots: [{ name: "Ghost" }, { id: "b", agent: "claude" }] },
    new Map(),
  );

  assert.deepEqual(
    bots.map((b) => b.id),
    ["b"],
  );
  // The name falls back to the id.
  assert.equal(bots[0].name, "b");
});

test("anything but a list of bots reads as no bots", () => {
  assert.deepEqual(parseBotList(undefined, new Map()), []);
  assert.deepEqual(parseBotList({ bots: "none" }, new Map()), []);
});

test("bot folders are matched by the id in their bot.json, and broken ones skipped", () => {
  const dir = botsDir({
    builder: JSON.stringify({ id: "bot-01", agent: "claude" }),
    broken: "{ not json",
    "no-id": JSON.stringify({ agent: "claude" }),
    "numeric-id": JSON.stringify({ id: 7 }),
    empty: null,
  });

  assert.deepEqual(
    [...readBotFolders(dir)],
    [["bot-01", join(dir, "builder")]],
  );
});

test("a missing bots folder gives no folders instead of an error", () => {
  assert.equal(
    readBotFolders(join(tmpdir(), "orca-bots-that-does-not-exist")).size,
    0,
  );
});

test("the default bot folder is read from its bot.json, trailing slash or not", () => {
  const dir = botsDir({
    builder: JSON.stringify({ id: "bot-01", name: "Builder", agent: "claude" }),
  });

  const read = readBotFromFolder(`${join(dir, "builder")}/`);

  assert.deepEqual(read, {
    id: "bot-01",
    name: "Builder",
    harness: "claude",
    specialty: "",
    paused: false,
    folder: join(dir, "builder"),
  });
});

test("a folder without an id or an agent is not an askable bot", () => {
  const dir = botsDir({
    "no-agent": JSON.stringify({ id: "bot-01" }),
    "no-id": JSON.stringify({ agent: "claude" }),
    empty: null,
  });

  for (const name of ["no-agent", "no-id", "empty", "missing"]) {
    assert.equal(readBotFromFolder(join(dir, name)), null);
  }
});

test("the default bot leads, then the last one used, then running before paused", () => {
  const bots = [
    bot({ id: "a", name: "Alpha" }),
    bot({ id: "p", name: "Aardvark", paused: true }),
    bot({ id: "l", name: "Last" }),
    bot({ id: "d", name: "Zed" }),
    bot({ id: "b", name: "Beta" }),
  ];

  assert.deepEqual(
    sortBots(bots, "l", "d").map((b) => b.id),
    ["d", "l", "a", "b", "p"],
  );
  // The input is left as it was.
  assert.deepEqual(
    bots.map((b) => b.id),
    ["a", "p", "l", "d", "b"],
  );
});

test("a prompt that starts with dashes still travels as the value of --prompt", () => {
  const args = botLaunchArgs(bot({}), "--help me with this");

  assert.ok(args.includes("--prompt=--help me with this"));
  assert.equal(args.includes("--help me with this"), false);
});

test("asking a bot starts a chat in its own folder and never takes the focus", () => {
  const args = botLaunchArgs(bot({ harness: "grok" }), "hi");

  assert.deepEqual(args.slice(0, 8), [
    "agent",
    "launch",
    "--agent",
    "grok",
    "--worktree",
    "path:/Users/you/.orca/bots/x",
    "--surface",
    "chat",
  ]);
  assert.equal(args.includes("--focus"), false);
  assert.equal(args.at(-1), "--json");
});

test("a bot whose folder is unknown is not launched into a guessed path", () => {
  assert.throws(
    () => botLaunchArgs(bot({ folder: null }), "hi"),
    /folder not found/,
  );
});

test("the session of a launch is read from its outcome, and a terminal has none", () => {
  assert.equal(
    extractSessionId({ outcome: { kind: "chat", sessionId: "s-1" } }),
    "s-1",
  );
  assert.equal(
    extractSessionId({ outcome: { kind: "terminal", handle: "term_1" } }),
    null,
  );
  assert.equal(extractSessionId({ outcome: { sessionId: "" } }), null);
  assert.equal(extractSessionId(undefined), null);
});
