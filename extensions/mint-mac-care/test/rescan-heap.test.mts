// Round 15, VM walk 6 F1 (12-04, `/Volumes/MintVMs/runs/raycast-store-1204f/REPORT.md`, W1-7): Free Disk › Optimizable
// with its look listed (1,964 rows), ⌘R; the copies answer landed while the disk Scan still ran, the renders went 46 →
// 71 → 88 MB with a 2,697,506-byte pane, and Raycast ended the command at its 100 MB heap.
//
// What must hold (CLAUDE.md 2026-10-30: memory at ten times the data within a stated bound): the walk's ⌘R, run through
// the extension's own code and Raycast 2.13.1's commit in a worker with Raycast's limit (`rescan-heap-probe.mts`),
// holds under 50 MB at every render it sends, at 1,964 rows and at 19,640. The bound: the selected pane draws at most
// `ROWS_DRAWN_MOST` (300) rows, so it stays under half a megabyte whatever the bucket holds. Before round 15
// (`98b356fecb`): 20.7 and 61.6 MB held, 104.1 MB read the walk's way at 1,964 rows
// (`output/raycast-release-2026-12/proofs/fix15/f1-rescan-heap.txt`).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

type Probe = {
  items: number;
  mode: "live" | "raw";
  ended?: string;
  liveAtSendMB: number;
  peakMB: number;
  heapOpenMB: number;
  heapLookMB: number;
  heapLandedMB: number;
  heapPartitionedMB: number;
  heapScannedMB: number;
  paneMB: number;
  payloadMB: number;
};

function probe(items: number, mode: "live" | "raw"): Probe {
  const out = execFileSync(
    process.execPath,
    [
      "--expose-gc",
      "--experimental-strip-types",
      "--import",
      new URL("./register.mjs", import.meta.url).pathname,
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      new URL("./rescan-heap-probe.mts", import.meta.url).pathname,
      String(items),
      "10",
      mode,
    ],
    { encoding: "utf8", timeout: 600_000 },
  );
  return JSON.parse(out.trim().split("\n").at(-1)!) as Probe;
}

/** Above what the probe's process holds before the opening (its modules), at any render it sends. */
const HELD_MB_MOST = 50;
/** The selected pane, whatever the bucket holds: 300 rows of about 1.4 KB with icons, and its footer. */
const PANE_MB_MOST = 0.5;

test(
  "F1: ⌘R with the look listed, the copies answer landing while the disk Scan beats, holds under 50 MB at 1,964 and 19,640 rows",
  { timeout: 1_200_000 },
  () => {
    for (const items of [1_964, 19_640]) {
      const at = probe(items, "live");
      const said = JSON.stringify(at);
      assert.equal(at.ended, undefined, `${items} rows: the worker ended (${said})`);
      const held = Math.max(
        at.liveAtSendMB,
        at.heapOpenMB,
        at.heapLookMB,
        at.heapLandedMB,
        at.heapPartitionedMB,
        at.heapScannedMB,
      );
      assert.ok(held < HELD_MB_MOST, `${items} rows: ${held} MB held at a render (${said})`);
      assert.ok(at.paneMB < PANE_MB_MOST, `${items} rows: a ${at.paneMB} MB pane (${said})`);
      console.log(`${items} rows: ${said}`);
    }
  },
);

test("F1: at the walk's size, the heap the walk read (no collection forced) stays under 50 MB", { timeout: 600_000 }, () => {
  const at = probe(1_964, "raw");
  const said = JSON.stringify(at);
  assert.equal(at.ended, undefined, said);
  assert.ok(at.peakMB < HELD_MB_MOST, `${at.peakMB} MB at the highest render (${said})`);
  console.log(`1964 rows, read as the walk read it: ${said}`);
});
