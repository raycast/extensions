// Round 11, VM walk 5 (12-03, `/Volumes/MintVMs/runs/raycast-store-1203e/REPORT.md`, O2, also in Store shot 2): Mac
// Status's Optimizable pane said 4.5 GB over rows that sum to 4.04 GB (Documents 3.6 GB, System Data 245 MB, Developer
// 189 MB, Applications 4 MB); its Safe to clean pane said 17.6 GB over rows that sum to 49.7 GB (System Data 34.6,
// Applications 9.5, Developer 4.5, Documents 1.1). The figure came from Free Disk's answer, the rows always from the
// Disk page's places.
//
// What must hold (contracts.md, "One fact, one expression": a parent equals the sum of the children it lists): every
// Mac Status pane whose figure sits over rows lists rows that add up to it, from where the figure came, or names the
// rest with a word already in the extension ("Other"). One test per pane and per place its figure comes from.
import assert from "node:assert/strict";
import test from "node:test";
import * as mintSaved from "../src/mint-saved.ts";
import { answerToKeep } from "../src/recent-answer.ts";
import { type DiskItem, type DiskScan, type OptimizePresent, type OptimizeScan } from "../src/mint-panes.ts";
import { GB } from "./free-disk-view.mts";
import { KEY, MINUTE, STAMP, type Mac, cacheMap, freeDisk, keepEffect, macStatus, store } from "./two-screens.mts";

/** Exact byte counts, as Mint sends them (a decimal times 1e9 is not always a whole number in floating point). */
const gb = (value: number) => Math.round(value * GB);
const mb = (value: number) => Math.round(value * 1_000_000);
const sum = (rows: Array<{ bytes: number }>) => rows.reduce((total, row) => total + row.bytes, 0);

/** A Safe to clean or Yours row with Mint's chip for it, as `disk.scan` and `disk.saved` answer. */
const row = (id: string, path: string, bytes: number, group: string, chip: string): DiskItem => ({
  id,
  label: path.split("/").pop()!,
  path,
  sizeBytes: bytes,
  defaultSelected: group === "rebuildable",
  tier: group === "rebuildable" ? "recommended" : "needs-review",
  group,
  chip,
});

/** Mint's own last Scan: Safe to clean 17.4 GB in three of Mint's chips, Yours 12.3 GB. */
const mintScan: DiskScan = {
  sessionID: "SAVED",
  sections: [
    {
      id: "caches",
      title: "Caches",
      items: [
        row("S1", "/Users/y/Library/Developer/Xcode/DerivedData", gb(9), "rebuildable", "Developer junk"),
        row("S2", "/Users/y/Library/Caches/com.spotify.client", gb(5.4), "rebuildable", "Caches"),
        row("S3", "/Users/y/Library/Logs/old", gb(3), "rebuildable", "Logs"),
      ],
    },
    {
      id: "downloads",
      title: "Downloads",
      items: [row("Y1", "/Users/y/Downloads/Windows11.iso", gb(12.3), "clutter", "Downloads")],
    },
  ],
};
/** The Raycast Scan of walk step W5: Safe to clean 17.6 GB, and the copies look with it (4.5 GB). */
const raycastScan: DiskScan = {
  sessionID: "SCAN",
  sections: [
    {
      id: "caches",
      title: "Caches",
      items: [
        row("C1", "/Users/y/Library/Developer/Xcode/DerivedData", gb(9.1), "rebuildable", "Developer junk"),
        row("C2", "/Users/y/Library/Caches/com.spotify.client", gb(5.5), "rebuildable", "Caches"),
        row("C3", "/Users/y/Library/Logs/old", gb(3), "rebuildable", "Logs"),
      ],
    },
  ],
};
const X = gb(4.5);
const copies: OptimizeScan = {
  sessionID: "COPIES",
  includesCompressions: true,
  items: [
    {
      id: "P1",
      path: "/Users/y/Documents/clip.mov",
      estimatedSavingBytes: gb(3.6),
      kind: "compression",
      reason: "Idle",
    },
    {
      id: "P2",
      path: "/Users/y/.codex/sessions/2026/11/06/rollout.jsonl",
      estimatedSavingBytes: gb(0.7),
      kind: "compression",
      reason: "Idle",
    },
    {
      id: "P3",
      path: "/Users/y/flutter/bin/cache/artifacts/FlutterMacOS",
      keeper: "/Users/y/flutter/bin/cache/artifacts/FlutterMacOS.orig",
      estimatedSavingBytes: gb(0.2),
      kind: "copy",
      reason: "Identical copy",
    },
  ],
};
const present: OptimizePresent = { offeredItemIDs: ["P1", "P2", "P3"], supersededDiskItemIDs: [] };

/** The Disk page's groups and places of the walk (Optimizable 4.038 GB, Safe to clean 49.7 GB). */
const pageGroups = { optimizableBytes: gb(4.038), safeToCleanBytes: gb(49.7), yoursBytes: gb(12.3), keepBytes: 0 };
const places = [
  { title: "System Data", optimizable: mb(245), safeToClean: gb(34.6), yours: 0 },
  { title: "Applications", optimizable: mb(4), safeToClean: gb(9.5), yours: 0 },
  { title: "Developer", optimizable: mb(189), safeToClean: gb(4.5), yours: 0 },
  { title: "Documents", optimizable: gb(3.6), safeToClean: gb(1.1), yours: gb(12.3) },
];

function walkMac(now = Date.now()): Mac & { copiesAt: number } {
  const mintScanAt = now - 30 * MINUTE;
  cacheMap().clear();
  const m = {
    now,
    copiesAt: mintScanAt - 10 * MINUTE,
    savedAnswer: {
      available: true,
      sessionID: mintScan.sessionID,
      sections: mintScan.sections,
      savedAt: new Date(mintScanAt).toISOString(),
      askedAt: now - 30_000,
    },
    page: { groups: pageGroups, at: mintScanAt },
    places,
    menuBar: { at: mintScanAt, reclaimableBytes: gb(21.4) },
  };
  store.keepSaved(STAMP, m.savedAnswer);
  return m;
}

/** Each Disk pane of Mac Status lists rows that add up to its figure, at most five. */
function assertAddsUp(pane: { bytes?: number; where: Array<{ title: string; bytes: number }> }, what: string) {
  assert.ok(pane.bytes !== undefined && pane.bytes > 0, `${what} has a figure`);
  assert.ok(pane.where.length > 0, `${what} lists what makes it up`);
  assert.ok(pane.where.length <= 5, `${what} lists ${pane.where.length} rows`);
  assert.equal(
    sum(pane.where),
    pane.bytes,
    `${what}: ${Number(pane.bytes) / GB} GB over ${pane.where.map((one) => `${one.title} ${one.bytes / GB}`).join(", ")}`,
  );
}

test("O2: after a Raycast Scan (walk shot 2), Safe to clean's 17.6 GB lists rows that add up to 17.6 GB", () => {
  const m = walkMac();
  store.keepRecent(
    KEY,
    answerToKeep({
      at: m.now - 3 * MINUTE,
      disk: raycastScan,
      copies,
      present,
      partitioned: true,
      diskSession: "SCAN",
      copiesSpent: false,
    })!,
  );
  const ms = macStatus(m, m.copiesAt);
  assert.equal(ms.safeToClean, gb(17.6));
  assertAddsUp(ms.safeToCleanPane, "Safe to clean");
  assert.deepEqual(
    ms.safeToCleanPane.where.map((one) => one.title),
    ["Developer junk", "Caches", "Logs"],
    "the chips Free Disk's pane gives the same rows",
  );
  // Optimizable from the same answer's copies: 4.5 GB over what they add up to, by where each file is.
  assert.equal(ms.optimizablePane.bytes, X);
  assertAddsUp(ms.optimizablePane, "Optimizable");
});

test("O2: after round 9's look at Optimizable alone, Optimizable's 4.5 GB lists rows that add up to 4.5 GB", () => {
  const m = walkMac();
  const landed = m.now - MINUTE;
  keepEffect(freeDisk(m, m.copiesAt, { copiesData: copies, presentData: present, copiesDoneAt: landed }));
  const ms = macStatus(m, landed);
  assert.equal(ms.optimizablePane.bytes, X);
  assertAddsUp(ms.optimizablePane, "Optimizable");
});

test("O2: Mint's last Scan listed: Safe to clean's 17.4 GB lists Mint's chips for those rows", () => {
  const m = walkMac();
  const ms = macStatus(m, m.copiesAt);
  assert.equal(ms.safeToClean, gb(17.4));
  assertAddsUp(ms.safeToCleanPane, "Safe to clean");
  // Optimizable from the Disk page (its look at copies is older): the page's places add up to the page's figure.
  assert.equal(ms.optimizablePane.bytes, gb(4.038));
  assertAddsUp(ms.optimizablePane, "Optimizable");
});

test("O2: the Disk page's own figure (a Mint without disk.saved) lists its places, the rest as Other, never more than five", () => {
  const m = walkMac();
  // Such a Mint keeps no answer of its last Scan in Raycast: Free Disk lists only Raycast's own Scan.
  cacheMap().clear();
  // Six places that leave 0.7 GB unnamed: five rows, the last "Other" (the sixth place and what no place names).
  const six = [
    ...places.map((place) => ({ ...place })),
    { title: "Mail", optimizable: 0, safeToClean: gb(0.5), yours: 0 },
    { title: "Photos", optimizable: 0, safeToClean: gb(0.2), yours: 0 },
  ];
  six[0].safeToClean = gb(33.2);
  const ms = macStatus({ ...m, places: six }, m.copiesAt, {
    version: { capabilities: ["surface.groups.v1", "surface.optimizable.v1"] },
  });
  assert.equal(ms.safeToClean, gb(49.7));
  assertAddsUp(ms.safeToCleanPane, "Safe to clean");
  assert.equal(ms.safeToCleanPane.where.at(-1)?.title, "Other");
});

test("paneParts: parts of another figure are never listed; the rest is Other; an Other part takes it", () => {
  const { paneParts } = mintSaved;
  assert.equal(typeof paneParts, "function");
  const parts = [
    { title: "System Data", bytes: gb(34.6) },
    { title: "Applications", bytes: gb(9.5) },
  ];
  assert.deepEqual(paneParts(gb(17.6), parts), [], "49.7 GB of places under 17.6 GB: none");
  assert.deepEqual(paneParts(undefined, parts), []);
  assert.deepEqual(paneParts(0, parts), []);
  assert.deepEqual(paneParts(gb(5), []), [], "no part named: nothing to list");
  assert.deepEqual(paneParts(gb(45), parts), [...parts, { title: "Other", bytes: gb(0.9) }]);
  assert.deepEqual(
    paneParts(gb(10), [
      { title: "Caches", bytes: gb(6) },
      { title: "Other", bytes: gb(1) },
    ]),
    [
      { title: "Caches", bytes: gb(6) },
      { title: "Other", bytes: gb(4) },
    ],
  );
});
