import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// DZG-912, VM walk 12-03 V-F4 and the second walk's W2-R2 (REPORT.md "F1 (R2)", evidence walk/R2-run, walk/R2-quit:
// 16 of 20 opens held a Claude Code row below the fold, so ⇧⌘P would have acted on a conversation nobody saw).
// Round 2 asked Raycast for the first row once both reads were in and dropped the ask on any other reported row;
// Raycast reported the row it held before it applied the ask, so the ask was dropped. The fix draws nothing that can
// move: no conversation row is drawn until both reads have answered, and then every row is drawn at once, in order.
// Nothing here depends on the order in which Raycast reports a selection or applies a selectedItemId: the list asks
// for none and listens to none.
const src = readFileSync(join(import.meta.dirname, "..", "src", "mint-conversations.tsx"), "utf8");
const conversationsView = src.slice(src.indexOf("function Conversations("), src.indexOf("function Pictures("));
const asking = readFileSync(join(import.meta.dirname, "..", "src", "asking-mint.tsx"), "utf8");
const load = async () => (await import("../src/conversations-selection.ts").catch(() => ({}))) as Record<string, any>;

type Read = { loading: boolean; failed: boolean; rows: string[] };
const answered = (...rows: string[]): Read => ({ loading: false, failed: false, rows });
const out: Read = { loading: true, failed: false, rows: [] };
const failed: Read = { loading: false, failed: true, rows: [] };
// usePromise keeps its last answer while it reads again (Look Again, after an action): "cached".
const again = (...rows: string[]): Read => ({ loading: true, failed: false, rows });

/** The ids the list draws for one state, through the real module, in the order the view draws them. */
async function drawn(codex: Read, claude: Read, archives?: Read): Promise<string[]> {
  const { conversationLook, drawnConversationRows, conversationRowId } = await load();
  assert.equal(typeof conversationLook, "function", "conversationLook is missing");
  assert.equal(typeof drawnConversationRows, "function", "drawnConversationRows is missing");
  return drawnConversationRows(conversationLook(codex, claude, archives), {
    codex: conversationRowId.codex,
    claude: conversationRowId.claude,
    archive: conversationRowId.archive,
  });
}

/**
 * Raycast as the walk saw it: a row it holds stays selected while it is drawn, wherever rows are drawn around it; when
 * it is no longer drawn, Raycast picks a row of the new list. Two picks are modelled, the first row and the row at the
 * old index, since the walk did not pin which one Raycast uses. The list asks for no row, so no event order applies.
 */
function raycast(lists: string[][], pick: "first" | "same index"): string | undefined {
  let held: string | undefined;
  let index = 0;
  for (const rows of lists) {
    if (held !== undefined && rows.includes(held)) {
      index = rows.indexOf(held);
      continue;
    }
    index = pick === "first" ? 0 : Math.min(index, rows.length - 1);
    held = rows[index];
  }
  return held;
}

/** No row is ever drawn above a row that was already drawn: a held row can only leave the list, never sink in it. */
function neverDrawnAbove(lists: string[][]) {
  for (let i = 1; i < lists.length; i++) {
    const before = lists[i - 1];
    const after = lists[i];
    for (const row of before) {
      if (!after.includes(row)) continue;
      const above = after.slice(0, after.indexOf(row));
      for (const newer of above)
        assert.ok(
          before.indexOf(newer) !== -1 && before.indexOf(newer) < before.indexOf(row),
          `${newer} was drawn above ${row}, which was already on screen: ${JSON.stringify(before)} → ${JSON.stringify(after)}`,
        );
    }
  }
}

const READING = "asking-mint";

test("W2-R2: the walk's order, Claude Code first: nothing but the reading row until Codex answers, then the top row", async () => {
  const lists = [
    await drawn(out, out),
    await drawn(out, answered("t1", "t2")),
    await drawn(answered("f1", "f2"), answered("t1", "t2")),
  ];
  assert.deepEqual(lists[0], [READING]);
  assert.deepEqual(lists[1], [READING], "Claude Code's rows wait for Codex's answer");
  assert.deepEqual(lists[2], ["codex:f1", "codex:f2", "claude:t1", "claude:t2"]);
  neverDrawnAbove(lists);
  for (const pick of ["first", "same index"] as const) assert.equal(raycast(lists, pick), "codex:f1", pick);
});

test("W2-R2: Codex first lands on the same row, and so do both at once", async () => {
  const lists = [
    await drawn(out, out),
    await drawn(answered("f1", "f2"), out),
    await drawn(answered("f1", "f2"), answered("t1")),
  ];
  assert.deepEqual(lists[1], [READING], "Codex's rows wait for Claude Code's answer");
  neverDrawnAbove(lists);
  for (const pick of ["first", "same index"] as const) assert.equal(raycast(lists, pick), "codex:f1", pick);
  const together = [await drawn(out, out), await drawn(answered("f1"), answered("t1"))];
  for (const pick of ["first", "same index"] as const) assert.equal(raycast(together, pick), "codex:f1", pick);
});

test("W2-R2: a failed read is an answer: its error row is drawn in its place, first if it is Codex's", async () => {
  // Codex fails after Claude Code answered.
  let lists = [await drawn(out, out), await drawn(out, answered("t1")), await drawn(failed, answered("t1"))];
  assert.deepEqual(lists[2], ["codex:error", "claude:t1"]);
  neverDrawnAbove(lists);
  assert.equal(raycast(lists, "first"), "codex:error");
  // Claude Code fails after Codex answered.
  lists = [await drawn(out, out), await drawn(answered("f1"), out), await drawn(answered("f1"), failed)];
  assert.deepEqual(lists[2], ["codex:f1", "claude:error"]);
  assert.equal(raycast(lists, "first"), "codex:f1");
  // No Codex row: Claude Code's first row is the top row. Both failed: Codex's error row.
  assert.deepEqual(await drawn(answered(), answered("t1")), ["claude:t1"]);
  assert.deepEqual(await drawn(failed, failed), ["codex:error", "claude:error"]);
  // Both answered with nothing: no row, and no reading row either.
  assert.deepEqual(await drawn(answered(), answered()), []);
  // A section id never collides with another section's.
  const { conversationRowId } = await load();
  assert.notEqual(conversationRowId.codex("same"), conversationRowId.claude("same"));
});

test("W2-R2: Look Again and an action's re-read draw the reading row alone, then the fresh top row, even a new one", async () => {
  const before = await drawn(answered("f1", "f2"), answered("t1", "t2"));
  // Both answers are kept while they are read again ("cached"): none of their rows is drawn meanwhile, so the row
  // the person was on leaves the list instead of sinking under rows drawn above it.
  assert.deepEqual(await drawn(again("f1", "f2"), again("t1", "t2")), [READING]);
  // One read again (Retry on an error row) is a look too.
  assert.deepEqual(await drawn(again("f1", "f2"), answered("t1", "t2")), [READING]);
  assert.deepEqual(await drawn(answered("f1", "f2"), again("t1", "t2")), [READING]);
  for (const [codexAgain, claudeAgain] of [
    [answered("f0", "f1", "f2"), again("t1", "t2")],
    [again("f1", "f2"), answered("t1", "t2")],
  ] as const) {
    const lists = [
      before,
      await drawn(again("f1", "f2"), again("t1", "t2")),
      await drawn(codexAgain, claudeAgain),
      // Fresh data with a new top row, f0.
      await drawn(answered("f0", "f1", "f2"), answered("t1", "t2")),
    ];
    neverDrawnAbove(lists);
    // The person was on claude:t2, at the bottom of what was drawn.
    const person = [["claude:t2"], ...lists.slice(1)];
    for (const pick of ["first", "same index"] as const) assert.equal(raycast(person, pick), "codex:f0", pick);
  }
});

test("W2-R2: archives are drawn below the conversations, never while their look is out, and never above a row", async () => {
  // Asked after the conversations are in: nothing moves while the whole-Mac look runs, and its rows come last.
  const lists = [
    await drawn(answered("f1"), answered("t1"), out),
    await drawn(answered("f1"), answered("t1"), answered("a1", "a2")),
  ];
  assert.deepEqual(lists[0], ["codex:f1", "claude:t1"]);
  assert.deepEqual(lists[1], ["codex:f1", "claude:t1", "archive:a1", "archive:a2"]);
  neverDrawnAbove(lists);
  // Their own error row is an answer too, drawn where the rows would be.
  assert.deepEqual(await drawn(answered("f1"), answered(), failed), ["codex:f1", "archive:error"]);
  // While the conversations are read again, no archive row is drawn either: the reading row is alone.
  assert.deepEqual(await drawn(again("f1"), answered("t1"), answered("a1")), [READING]);
  // Archives read again keep none of their old rows: a row the person holds never vanishes under them later.
  assert.deepEqual(await drawn(answered("f1"), answered("t1"), again("a1")), ["codex:f1", "claude:t1"]);
  // Nothing else to list while only the archives are out: the reading row says Mint is still at it.
  assert.deepEqual(await drawn(answered(), answered(), out), [READING]);
});

test("W2-R2: the view draws only what the decision says, in its order, and asks Raycast for no row", () => {
  // The reading row's id is the one the decision draws.
  assert.match(asking, new RegExp(`id="${READING}"`));
  // No selectedItemId and no onSelectionChange: no event order can change what is selected.
  assert.doesNotMatch(conversationsView, /selectedItemId=/);
  assert.doesNotMatch(conversationsView, /onSelectionChange=/);
  assert.doesNotMatch(src, /releaseConversationSelection|conversationSelection\(/);
  // Every row comes from the decision, in the decision's order.
  const order = [
    /\{look\.reading \? <AskingMintRow/,
    /\{look\.codexFailed \? \(/,
    /id=\{conversationRowId\.codexError\}/,
    // Codex's rows, then Claude Code's (`sections`); Claude Code's error row is drawn where its rows would be.
    /\{sections\.map\(\(section, index\) =>/,
    /\{section\.rows\.map\(codexRow\)\}/,
    /\{section\.rows\.map\(claudeRow\)\}/,
    /\{look\.claudeFailed \? \(/,
    /id=\{conversationRowId\.claudeError\}/,
    /\{look\.archivesFailed \? \(/,
    /id=\{conversationRowId\.archiveError\}/,
    /\{look\.archives\.map\(\(archive\) =>/,
    /id=\{conversationRowId\.archive\(archive\.id\)\}/,
  ];
  let at = conversationsView.indexOf("<List\n");
  assert.notEqual(at, -1, "the list");
  for (const pattern of order) {
    const found = conversationsView.slice(at).search(pattern);
    assert.notEqual(found, -1, `${pattern} is missing, or out of the decision's order`);
    at += found + 1;
  }
  assert.match(conversationsView, /const look = conversationLook\(/);
  // A row is known by its file: Mint gives each conversation a new id in every answer (2026-12-22).
  assert.match(conversationsView, /id=\{conversationRowId\.codex\(familyKey\(family\)\)\}/);
  assert.match(conversationsView, /id=\{conversationRowId\.claude\(transcriptKey\(transcript\)\)\}/);
  assert.match(conversationsView, /\? heldSections\(listed\)\s*: \[\s*\{ tool: "codex" as const, rows: families \},/);
  // An archive re-read (after Optimize, or Retry) is a whole look, so the list goes back to its reading row too.
  assert.match(conversationsView, /async function onArchives[\s\S]*?\n {4}lookAgain\(\);\n {2}\}/);
  assert.match(
    conversationsView,
    /id=\{conversationRowId\.archiveError\}[\s\S]{0,200}<RetryActions onRetry=\{lookAgain\} \/>/,
  );
});
