import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import * as kept from "../src/conversations-kept.ts";
import type { ConversationFamily, Transcript } from "../src/mint-parity.ts";
import { reader, type ReadState } from "../src/reader.ts";

// AI Conversations opens on its last answer (Yukun, 2026-12-22). Before, every opening, Look Again and action drew one
// reading row until Mint had read all of Codex's and Claude Code's conversations again.
const MINUTE = 60_000;
const NOW = Date.parse("2026-12-22T12:00:00Z");
let made = 0;
/** A Codex conversation as Mint answers it: the same file, a new id every time. */
const family = (name: string, bytes: number, more: string[] = []): ConversationFamily => ({
  id: `id-${made++}`,
  title: name,
  paths: [`/c/${name}.jsonl`, ...more],
  bytes,
  conversations: 1 + more.length,
  archived: false,
});
const transcript = (name: string, sizeBytes: number): Transcript => ({
  id: `id-${made++}`,
  path: `/t/${name}.jsonl`,
  label: name,
  sizeBytes,
});
const codex = (sessionID: string, rows: ConversationFamily[], at = NOW) =>
  kept.codexListed({ sessionID, items: rows, optimizationAvailable: true }, at);
const claude = (sessionID: string, rows: Transcript[], at = NOW) => kept.claudeListed({ sessionID, items: rows }, at);
const drawn = (held: kept.Held | undefined) =>
  held
    ? kept
        .heldSections(held)
        .flatMap((part) =>
          part.tool === "codex"
            ? part.rows.map((row) => `codex:${row.title}`)
            : part.rows.map((row) => `claude:${row.label}`),
        )
    : [];
const there = () => true;
const first = () =>
  kept.landed(undefined, {
    codex: codex("C1", [family("a", 30), family("b", 20)]),
    claude: claude("T1", [transcript("x", 9), transcript("y", 5)]),
  })!;

/** No row is drawn above one already listed: a row the person is on can leave, never sink. */
function neverAbove(before: string[], after: string[]) {
  const kept = after.filter((row) => before.includes(row));
  assert.deepEqual(after.slice(0, kept.length), kept, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
  assert.deepEqual(
    kept,
    before.filter((row) => after.includes(row)),
    "in the order they were",
  );
}

test("the first list waits for both answers, largest first", () => {
  assert.equal(kept.landed(undefined, { codex: codex("C1", [family("a", 1)]) }), undefined);
  assert.equal(kept.landed(undefined, { claude: claude("T1", []) }), undefined);
  assert.deepEqual(drawn(first()), ["codex:a", "codex:b", "claude:x", "claude:y"]);
});

test("a read behind the list changes rows where they stand, though Mint gave every conversation a new id", () => {
  const held = first();
  const grown = codex("C2", [family("b", 90), family("a", 31)]);
  const next = kept.landed(held, { codex: grown })!;
  assert.deepEqual(drawn(next), drawn(held), "no row moves, whatever its size is now");
  assert.equal(next.codex.rows.find((row) => row.title === "b")?.bytes, 90, "its size is the fresh one");
  assert.equal(next.codex.sessionID, "C2");
  assert.equal(next.claude, held.claude, "Claude Code's rows are untouched until its own answer lands");
  assert.equal(kept.landed(next, { codex: grown }), next, "the same answer changes nothing");
});

test("a new conversation is listed below everything, a gone one leaves, in whichever order the answers land", () => {
  const news = {
    codex: codex("C2", [family("new", 99), family("a", 30)]),
    claude: claude("T2", [transcript("x", 9), transcript("y", 5), transcript("z", 88)]),
  };
  const before = first();
  const orders: Array<Array<"codex" | "claude">> = [
    ["codex", "claude"],
    ["claude", "codex"],
  ];
  for (const order of orders) {
    let held = before;
    for (const tool of order) {
      const next = kept.landed(held, { [tool]: news[tool] })!;
      neverAbove(drawn(held), drawn(next));
      held = next;
    }
    assert.deepEqual([...drawn(held)].sort(), ["claude:x", "claude:y", "claude:z", "codex:a", "codex:new"]);
    // The next opening sorts them again: nothing is drawn yet.
    const opened = kept.openedList({ codex: held.codex, claude: held.claude }, NOW, there);
    assert.deepEqual(drawn(opened), ["codex:new", "codex:a", "claude:z", "claude:x", "claude:y"]);
  }
});

test("opening: the kept list at once, less what is gone; a broken, future or month-old one is not listed", () => {
  const answers = { codex: first().codex, claude: first().claude };
  assert.deepEqual(drawn(kept.openedList(JSON.parse(JSON.stringify(answers)), NOW, there)), drawn(first()));
  assert.deepEqual(drawn(kept.openedList(answers, NOW, (path) => path !== "/c/a.jsonl" && path !== "/t/y.jsonl")), [
    "codex:b",
    "claude:x",
  ]);
  for (const broken of [undefined, null, 3, {}, { codex: answers.codex }, { ...answers, claude: { at: NOW } }])
    assert.equal(kept.openedList(broken, NOW, there), undefined);
  assert.equal(kept.openedList(answers, NOW - MINUTE, there), undefined);
  assert.equal(kept.openedList(answers, NOW + kept.CONVERSATIONS_MOST_MS, there), undefined);
  assert.equal(
    kept.openedList(answers, NOW, () => false),
    undefined,
    "nothing left to list",
  );
});

test("a conversation is itself when a linked copy is added, and is gone only when all its files are", () => {
  const alone = family("a", 1);
  const linked = family("a", 2, ["/c/z-copy.jsonl"]);
  assert.equal(kept.familyKey(alone), kept.familyKey(linked));
  assert.equal(kept.familyKey({ ...linked, paths: [...linked.paths].reverse() }), kept.familyKey(alone));
  const held = kept.firstList({ codex: codex("C1", [linked]), claude: claude("T1", []) });
  assert.equal(
    kept.withoutGone(held, (path) => path === "/c/z-copy.jsonl"),
    held,
  );
  assert.deepEqual(drawn(kept.withoutGone(held, () => false)), []);
});

test("a review is sent only while Mint takes it: 14 minutes, once, and no file written since", () => {
  const listed = codex("C1", [family("a", 1)]);
  const written = (at?: number) => () => at;
  const files = ["/c/a.jsonl"];
  assert.equal(kept.actsNow(listed, files, written(NOW - MINUTE), NOW + 13 * MINUTE), true);
  assert.equal(kept.actsNow(listed, files, written(NOW - MINUTE), NOW + 14 * MINUTE), false);
  assert.equal(kept.actsNow(listed, files, written(NOW + MINUTE), NOW + 2 * MINUTE), false, "still being written");
  assert.equal(kept.actsNow(undefined, files, written(), NOW), false);
  const held = kept.spent(first(), new Set(["C1"]));
  assert.equal(kept.actsNow(held.codex, files, written(), NOW), false);
  assert.equal(kept.actsNow(held.claude, ["/t/x.jsonl"], written(), NOW), true, "the other tool's review still serves");
  assert.equal(kept.spent(held, new Set(["C1"])), held);
});

test("a conversation started since is found: the folders it would be written in are looked at with the files", () => {
  assert.deepEqual(kept.foldersOf("codex", ["/h/.codex/sessions/2026/12/22/a.jsonl"], "/h").sort(), [
    "/h/.codex/sessions",
    "/h/.codex/sessions/2026",
    "/h/.codex/sessions/2026/12",
    "/h/.codex/sessions/2026/12/22",
  ]);
  // Never the tool's own folder (its database is written all day), wherever its home is.
  assert.deepEqual(kept.foldersOf("claude", ["/x/claude/projects/-h-app/b.jsonl"], "/h").sort(), [
    "/h/.claude/projects",
    "/x/claude/projects",
    "/x/claude/projects/-h-app",
  ]);
  assert.deepEqual(kept.foldersOf("codex", [], "/h"), ["/h/.codex/sessions"]);
});

test("an action on a listed row is sent with Mint's newest id for the same file", () => {
  const picked = first().codex.rows;
  const fresh = codex("C2", [family("b", 21), family("new", 5)]);
  const rows = kept.sameRows(fresh.rows, picked, kept.familyKey);
  assert.deepEqual(
    rows.map((row) => row.title),
    ["b"],
  );
  assert.notEqual(rows[0].id, picked.find((row) => row.title === "b")?.id);
});

/** A read the test answers by hand. */
function hand() {
  const calls: Array<{ signal: AbortSignal; answer: (value: string) => void; fail: (error: Error) => void }> = [];
  let state: ReadState<string> = { loading: false, at: 0 };
  const mine = reader<string>(
    (signal) =>
      new Promise((answer, fail) => {
        calls.push({ signal, answer, fail });
        signal.addEventListener("abort", () => fail(new Error("stopped")));
      }),
    (next) => (state = next(state)),
    () => NOW,
  );
  return { ...mine, calls, state: () => state };
}
const settled = () => new Promise((resolve) => setImmediate(resolve));

test("an action waits for the read under way, and for the newer one when that replaced it", async () => {
  const read = hand();
  read.read();
  const waiting = read.next();
  assert.equal(read.calls.length, 1, "no second read");
  read.read();
  assert.equal(read.calls[0].signal.aborted, true);
  await settled();
  assert.equal(read.state().loading, true, "the stopped read says nothing");
  assert.equal(read.state().error, undefined);
  read.calls[1].answer("fresh");
  assert.equal(await waiting, "fresh");
  assert.deepEqual(read.state(), { loading: false, data: "fresh", at: NOW });
});

test("a failed read keeps the last answer and is told to whoever waits; the next one starts anew", async () => {
  const read = hand();
  const first = read.next();
  read.calls[0].answer("old");
  await first;
  const failing = read.next();
  read.calls[1].fail(new Error("busy"));
  await assert.rejects(failing, /busy/);
  assert.equal(read.state().data, "old");
  assert.equal(read.state().error?.message, "busy");
  const again = read.next();
  read.calls[2].answer("new");
  assert.equal(await again, "new");
});

test("closing the view stops the read, and an action waiting for it ends without a word", async () => {
  const read = hand();
  let ended = false;
  void read.next().then(
    () => (ended = true),
    () => (ended = true),
  );
  read.close();
  assert.equal(read.calls[0].signal.aborted, true);
  await settled();
  assert.equal(ended, false);
  assert.equal(read.calls.length, 1, "no new read after closing");
});

test("the view: the kept list on opening, no read while its review still serves, every change sent for its files", () => {
  const src = readFileSync(join(import.meta.dirname, "..", "src", "mint-conversations.tsx"), "utf8");
  const view = src.slice(src.indexOf("function Conversations("), src.indexOf("function Pictures("));
  assert.match(view, /useState\(\(\) => openedList\(readConversations\(\), Date\.now\(\), stillThere\)\)/);
  assert.match(view, /codex: held\?\.codex\.rows\.flatMap\(familyFiles\)/);
  assert.match(view, /claude: held\?\.claude\.rows\.flatMap\(transcriptFiles\)/);
  assert.match(
    view,
    /actsNow\(held\?\.\[tool\], \[\.\.\.files\[tool\], \.\.\.foldersOf\(tool, files\[tool\]\)\], writtenAt\)/,
  );
  assert.match(view, /return \{ codex: !serves\("codex"\), claude: !serves\("claude"\) \};/);
  // Both actions send the review's own session and ids, never the listed row's, and mark it used first.
  assert.equal(view.match(/sessionID: review\.sessionID,/g)?.length, 2);
  assert.equal(view.match(/used\.add\(review\.sessionID\);/g)?.length, 2);
  assert.doesNotMatch(view, /codex\.data!|claude\.data!/);
  assert.match(view, /changed\("codex"\);\n {2}\}/);
  assert.match(view, /changed\("claude"\);\n {2}\}/);
});
