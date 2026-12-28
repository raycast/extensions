import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { historyRows } from "../src/mint-parity.ts";
import type { HistoryAnswer } from "../src/mint-parity.ts";

// VM walk 12-03 V-H1: Mint History listed "0 B moved to the Trash · 2 items" for W2's move of two Yours rows (34 MB)
// to the Trash, while "Can be put back" showed the same run as "Moved 2 items to the Trash · 34 MB". Mint's
// `history.list` sends each disk run as `ActionHistoryStore.DiskCleanRecord`: `freedBytes` is the capacity Mint saw
// come back (0 for a move to the Trash), `movedToTrashBytes` and `permanentlyDeletedBytes` are what the run moved.
// The records below have the fields Mint 1.2.7 encodes.

const src = readFileSync(join(import.meta.dirname, "..", "src", "mint-history.tsx"), "utf8");
const guard = (await import("../src/put-back-guard.ts")) as Record<string, unknown>;
/** The rows Mint History draws: its own function once it has one, else what it calls today. */
const pageRows = (answer: HistoryAnswer) =>
  (typeof guard.historyPageRows === "function" ? (guard.historyPageRows as typeof historyRows) : historyRows)(answer);

type MintDiskRecord = NonNullable<HistoryAnswer["disk"]>[number] & {
  movedToTrashBytes?: number;
  permanentlyDeletedBytes?: number;
};
const record = (fields: Partial<MintDiskRecord>): MintDiskRecord => ({
  date: "2026-12-03T21:06:00Z",
  freedBytes: 0,
  itemCount: 2,
  movedToTrash: false,
  movedToTrashBytes: 0,
  permanentlyDeletedBytes: 0,
  permanentlyDeleted: false,
  lossless: false,
  autoCareBucket: null,
  ...fields,
});

test("V-H1: a run moved to the Trash shows the size it moved, not the 0 B the Trash gave back yet", () => {
  // W2: 141,816,651 → 108,167,730 bytes of the free week, 33,648,921 bytes moved.
  const [row] = pageRows({ disk: [record({ movedToTrash: true, movedToTrashBytes: 33_648_921 })] });
  assert.equal(row.title, "33.6 MB moved to the Trash");
  assert.equal(row.detail, "2 items");
});

test("V-H1: a deleted run shows what it deleted; a run that did both is cleaned, both sizes together", () => {
  const rows = pageRows({
    disk: [
      record({
        date: "2026-12-03T20:59:00Z",
        itemCount: 10,
        permanentlyDeleted: true,
        permanentlyDeletedBytes: 737_300_000,
        freedBytes: 702_000_000,
      }),
      record({
        date: "2026-12-03T20:58:00Z",
        itemCount: 3,
        movedToTrash: true,
        movedToTrashBytes: 10_000_000,
        permanentlyDeleted: true,
        permanentlyDeletedBytes: 5_000_000,
        freedBytes: 4_900_000,
      }),
    ],
  });
  assert.deepEqual(
    rows.map((row) => row.title),
    ["737.3 MB deleted", "15 MB cleaned"],
  );
});

test("V-H1: Optimize and a record from a Mint before the split keep the size they had", () => {
  const rows = pageRows({
    disk: [
      record({ date: "2026-12-03T21:00:00Z", itemCount: 11, lossless: true, freedBytes: 27_600_000 }),
      // Mint before `movedToTrashBytes`: `freedBytes` was what the run moved.
      { date: "2026-11-01T10:00:00Z", freedBytes: 2_000_000_000, itemCount: 4, movedToTrash: true, autoCareBucket: null },
    ],
  });
  assert.deepEqual(
    rows.map((row) => row.title),
    ["27.6 MB optimized, nothing deleted", "2 GB moved to the Trash"],
  );
});

test("V-H1: Mint's answer is read, never changed, and the page draws through the one function", () => {
  const answer: HistoryAnswer = { disk: [record({ movedToTrash: true, movedToTrashBytes: 5_000 })] };
  const before = JSON.stringify(answer);
  pageRows(answer);
  assert.equal(JSON.stringify(answer), before);
  assert.equal(pageRows({}).length, 0);
  assert.match(src, /historyPageRows\(data\)/);
  assert.doesNotMatch(src, /\bhistoryRows\(/);
});
