import assert from "node:assert/strict";
import test from "node:test";
import { formatBytes, formatCompact, plural } from "../src/mint-cli.ts";
import * as parity from "../src/mint-parity.ts";
import { undoKind } from "../src/mint-panes.ts";
import type { UndoBatch } from "../src/mint-panes.ts";
import { balanced, evaluate, valueAfter, viewSource } from "./source-expression.mts";

// VM walk 2 12-03 W2-D1: "Uninstall Rectangle?" said "11 MB moves to the Trash, where you can put it back." The
// receipt then said "Rectangle uninstalled · 96 B back", and History's "Can be put back" row said "96 B", while its
// "Everything Mint did" row said "10.8 MB to the Trash" and the free week dropped by 10,848,476 bytes
// (`evidence/walk/R4-b/alert.txt`, `R4-d/receipt.txt`, `R5-k/list.txt`, `access/access.txt`).
//
// Mint's side (read, not changed): `OperationJournal.recordUninstallRun` journals each uninstalled item with
// `fileSize: FileHasher.fileSize(at: record.trashPath)`, on purpose ("Undo validation compares the filesystem object's
// own size … for an .app bundle … FileManager reports the directory entry size"), and `undo.list` sums those into
// `totalBytes` (RaycastSurfaceCommand.swift). For Rectangle.app that is its folder entry, 96 B. `uninstall.execute`'s
// `freedBytes` and `history.list`'s uninstall record are the scanner's recursive size, the 10.8 MB that moved.

/** Rectangle's uninstall as Mint 1.2.7 answered it: its own figure, and the undo batch `undo.list` listed. */
const RECTANGLE_FREED = 10_848_476;
const rectangleBatch: UndoBatch = {
  id: "5C0D2E1A-0000-4000-8000-000000000001",
  kind: "journal",
  timestamp: "2026-12-03T15:41:14Z",
  trigger: "uninstall",
  folderPath: "/Applications",
  operationCount: 1,
  totalBytes: 96,
  fileNames: ["Rectangle.app"],
  files: [{ name: "Rectangle.app", bytes: 96, to: "Trash" }],
};

const uninstall = viewSource("mint-uninstall.tsx");
const lastUninstall = uninstall.slice(uninstall.indexOf("function LastUninstall("));

/** The receipt's title, as `LastUninstall` writes it from Mint's batch (`found`) and the run's record (`last`). */
function receiptTitle(found: UndoBatch | undefined, data: Record<string, unknown>): string {
  const bytes = valueAfter(lastUninstall, "const found = batch.data;", "const bytes =", /;/);
  const title = valueAfter(lastUninstall, "const found = batch.data;", "const title =", /;/);
  const last = { at: Date.parse("2026-12-03T15:41:10Z"), data };
  return evaluate<string>(`(() => { const bytes = ${bytes}; return ${title}; })()`, { found, last, formatCompact });
}

test("W2-D1: the receipt of a run Raycast saw finish shows the size that moved, as the question said it", () => {
  const asked = valueAfter(uninstall, "const running = await runningInside(app.path);", "message:", /,\s*\n/);
  // What the question said for Rectangle's one row, 10,848,476 bytes, not running, no password.
  const question = evaluate<string>(asked, {
    bytes: RECTANGLE_FREED,
    formatCompact,
    running: [],
    app: { name: "Rectangle" },
    adminCount: () => undefined,
    items: [],
    version: "1.2.7",
  });
  assert.equal(question, "11 MB moves to the Trash, where you can put it back.");
  const title = receiptTitle(rectangleBatch, {
    name: "Rectangle",
    path: "/Applications/Rectangle.app",
    done: true,
    bytes: RECTANGLE_FREED,
    removedApp: true,
    count: 1,
  });
  assert.equal(title, "Rectangle uninstalled · 11 MB back");
});

test("W2-D1: a run Raycast did not see finish never shows the app folder's own 96 B as what came back", () => {
  // A hand-off to Mint (the password case), or a window that closed: the receipt is read from Mint's undo records.
  const title = receiptTitle(rectangleBatch, { name: "Rectangle", path: "/Applications/Rectangle.app" });
  assert.doesNotMatch(title, /96 B/);
  assert.equal(title, "Rectangle uninstalled");
});

test("W2-D1: History's put-back row for an uninstall shows no size from the app folder's own entry", () => {
  const history = viewSource("mint-history.tsx");
  const section = history.slice(history.indexOf("title={undoTitle(batch)}"));
  const subtitle = balanced(section, section.indexOf("subtitle="), "{");
  const shown = (batch: UndoBatch) =>
    evaluate<string | undefined>(subtitle, {
      batch,
      kind: undoKind(batch.trigger),
      plural,
      formatBytes,
      formatCompact,
      ...(typeof (parity as Record<string, unknown>).putBackSubtitle === "function"
        ? { putBackSubtitle: (parity as Record<string, unknown>).putBackSubtitle }
        : {}),
    });
  assert.equal(
    shown(rectangleBatch),
    undefined,
    "an uninstall's batch size is the bundle's folder entry, not its contents",
  );
  // A move to the Trash keeps its size; an organize run keeps its count.
  assert.match(
    shown({ ...rectangleBatch, trigger: "declutter", fileNames: ["cache.bin"], totalBytes: 2_000_000 }) ?? "",
    /^2(\.0)? MB$/,
  );
  assert.equal(shown({ ...rectangleBatch, trigger: "organize", operationCount: 3 }), "3 files");
});
