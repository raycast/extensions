import assert from "node:assert/strict";
import test from "node:test";
import { formatBytes, formatCompact, plural } from "../src/mint-cli.ts";
import * as parity from "../src/mint-parity.ts";
import { undoKind } from "../src/mint-panes.ts";
import type { UndoBatch } from "../src/mint-panes.ts";
import { historyPageRows } from "../src/put-back-guard.ts";
import { balanced, evaluate, viewSource } from "./source-expression.mts";

// VM walk 2 12-03 W2-D3: Mint History showed "1.3 MB moved to the Trash" under "Everything Mint did" and the same run
// as "1 MB" under "Can be put back"; "1.6 MB" as "2 MB" (`evidence/walk/R5-k/list.txt`). The put-back row used
// `formatCompact`, the activity row `formatBytes`. The put-back row's subtitle is read from mint-history.tsx itself.

const history = viewSource("mint-history.tsx");
const row = history.slice(history.indexOf("title={undoTitle(batch)}"));
const subtitle = balanced(row, row.indexOf("subtitle="), "{");
const putBackShown = (batch: UndoBatch) =>
  evaluate<string | undefined>(subtitle, {
    batch,
    kind: undoKind(batch.trigger),
    plural,
    formatBytes,
    formatCompact,
    putBackSubtitle: (parity as Record<string, unknown>).putBackSubtitle,
  });

/** One move to the Trash of `bytes`, as `undo.list` and `history.list` both list it. */
function run(bytes: number, at: string) {
  const batch: UndoBatch = {
    id: `batch-${bytes}`,
    kind: "journal",
    timestamp: at,
    trigger: "declutter",
    folderPath: "/Users/admin/Library/Caches",
    operationCount: 1,
    totalBytes: bytes,
    fileNames: ["cache.bin"],
  };
  const disk = {
    date: at,
    freedBytes: 0,
    itemCount: 1,
    movedToTrash: true,
    movedToTrashBytes: bytes,
    permanentlyDeletedBytes: 0,
    permanentlyDeleted: false,
    lossless: false,
    autoCareBucket: null,
  };
  return { batch, disk };
}

test("W2-D3: the same size reads the same under 'Can be put back' and 'Everything Mint did'", () => {
  // The walk's two runs: 1.3 MB and 1.6 MB moved to the Trash.
  for (const [bytes, size] of [
    [1_312_480, "1.3 MB"],
    [1_587_110, "1.6 MB"],
  ] as const) {
    const { batch, disk } = run(bytes, "2026-12-03T15:47:00Z");
    const [activity] = historyPageRows({ disk: [disk] });
    assert.equal(activity.title, `${size} moved to the Trash`);
    assert.equal(putBackShown(batch), size);
  }
  // Every unit the activity rows use.
  for (const bytes of [512, 48_200, 999_960_000, 2_345_678_901]) {
    const { batch, disk } = run(bytes, "2026-12-03T15:47:00Z");
    const [activity] = historyPageRows({ disk: [disk] });
    assert.equal(`${putBackShown(batch)} moved to the Trash`, activity.title);
  }
});

test("W2-D3: other commands keep formatCompact as it is", () => {
  assert.equal(formatCompact(1_312_480), "1 MB");
  assert.equal(formatCompact(1_587_110), "2 MB");
});
