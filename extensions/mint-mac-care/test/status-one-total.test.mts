// Round 11, VM walk 5 (12-03, `/Volumes/MintVMs/runs/raycast-store-1203e/REPORT.md`, F1): with only Mint's own Scan
// (no Raycast Scan), Free Disk read "21.5 GB can come back" (Optimizable 4.0 + its listed Safe to clean 17.4) and Mac
// Status "53.7 GB" (4.0 + 49.7): Mac Status's Safe to clean was the Disk page's grouping (System Data 34.6, Applications
// 9.5, Developer 4.5, Documents 1.1), not the rows Free Disk lists. After the round 9 look (4.5 GB): 21.9 vs 54.1.
//
// What must hold (Yukun, 2026-12-03, "Yes, use those": one Disk total on both screens, Optimizable + Safe to clean,
// without Yours; contracts.md "One fact, one expression"): Free Disk's Disk line and Mac Status's search bar give the
// same total, and Mac Status's Safe to clean is the figure Free Disk lists, whatever Raycast has kept.
import assert from "node:assert/strict";
import test from "node:test";
import { type DiskScan, type OptimizePresent, type OptimizeScan } from "../src/mint-panes.ts";
import { GB, bytesOf, item } from "./free-disk-view.mts";
import { MINUTE, STAMP, type Mac, cacheMap, freeDisk, keepEffect, macStatus, store } from "./two-screens.mts";

const MB = 1_000_000;

/** Mint's own last Scan on the walk's Mac: Safe to clean 17.4 GB (its listed rows), Yours 12.3 GB, Keep 3.7 GB. */
const mintScan: DiskScan = {
  sessionID: "SAVED",
  sections: [
    {
      id: "caches",
      title: "Caches",
      items: [
        item("S1", "Xcode DerivedData", "/Users/y/Library/Developer/Xcode/DerivedData", 9 * GB, "rebuildable"),
        item("S2", "Simulator caches", "/Users/y/Library/Developer/CoreSimulator/Caches", 5.4 * GB, "rebuildable"),
        item("S3", "npm cache", "/Users/y/.npm/_cacache", 3 * GB, "rebuildable"),
      ],
    },
    {
      id: "downloads",
      title: "Downloads",
      items: [
        item("Y1", "Windows11.iso", "/Users/y/Downloads/Windows11.iso", 6.3 * GB, "clutter"),
        item("Y2", "Ubuntu.iso", "/Users/y/Downloads/Ubuntu.iso", 6 * GB, "clutter"),
      ],
    },
    {
      id: "photos",
      title: "Photos",
      items: [item("K1", "Photos Library", "/Users/y/Pictures/Photos Library.photoslibrary", 3.7 * GB, "personal")],
    },
  ],
};
const SAFE = 17.4 * GB;
/** The Disk page's groups from that Scan: its own grouping of the whole disk, Safe to clean 49.7 GB. */
const pageGroups = {
  optimizableBytes: 4.038 * GB,
  safeToCleanBytes: 49.7 * GB,
  yoursBytes: 12.3 * GB,
  keepBytes: 3.7 * GB,
};
/** The page's places (`disk-presentation-v1.json` tree), as Mac Status's panes listed them in the walk. */
const places = [
  { title: "System Data", optimizable: 245 * MB, safeToClean: 34.6 * GB, yours: 0 },
  { title: "Applications", optimizable: 4 * MB, safeToClean: 9.5 * GB, yours: 0 },
  { title: "Developer", optimizable: 189 * MB, safeToClean: 4.5 * GB, yours: 0 },
  { title: "Documents", optimizable: 3.6 * GB, safeToClean: 1.1 * GB, yours: 12.3 * GB },
];
/** Round 9's look at Optimizable alone (X = 4.5 GB), from Free Disk's ↵ "Scan Optimizable". */
const X = 4.5 * GB;
const copies: OptimizeScan = {
  sessionID: "COPIES",
  includesCompressions: true,
  items: [
    {
      id: "P1",
      path: "/Users/y/Documents/clip.mov",
      estimatedSavingBytes: 3 * GB,
      kind: "compression",
      reason: "Idle",
    },
    {
      id: "P2",
      path: "/Users/y/.codex/sessions/r.jsonl",
      estimatedSavingBytes: 1.5 * GB,
      kind: "compression",
      reason: "Idle",
    },
  ],
};
const present: OptimizePresent = { offeredItemIDs: ["P1", "P2"], supersededDiskItemIDs: [] };

/** The walk's Mac: Mint scanned 4 min before, its Disk page drew that Scan, Mint looked at copies 10 min before that. */
function walkMac(now = Date.now()): Mac & { mintCopiesAt: number } {
  const mintScanAt = now - 4 * MINUTE;
  return {
    now,
    mintCopiesAt: mintScanAt - 10 * MINUTE,
    savedAnswer: {
      available: true,
      sessionID: mintScan.sessionID,
      sections: mintScan.sections,
      savedAt: new Date(mintScanAt).toISOString(),
      askedAt: now - 30_000,
    },
    page: { groups: pageGroups, at: mintScanAt },
    places,
    menuBar: { at: mintScanAt, reclaimableBytes: 21.5 * GB },
  };
}

/** A Mac whose Raycast keeps nothing: no Raycast Scan, Free Disk never opened since Mint wrote `last-scan.json`. */
function bareMac() {
  cacheMap().clear();
  return walkMac();
}

/** The same Mac after Free Disk listed Mint's last Scan once: its answer kept for this `last-scan.json`. */
function listedMac() {
  const m = bareMac();
  store.keepSaved(STAMP, m.savedAnswer);
  return m;
}

/** The figure in a line ("21.4 GB can come back · …"). */
const figureOf = (line: string | undefined) => line?.match(/^([\d.]+ [KMGT]?B) can come back/)?.[1];

test("F1: Mint's own Scan only, Free Disk opened first: Mac Status shows the total and the Safe to clean Free Disk lists", () => {
  const m = listedMac();
  const fd = freeDisk(m, m.mintCopiesAt);
  assert.equal(fd.source, "saved");
  assert.equal(bytesOf(fd.sections, "safeToClean"), SAFE);
  assert.equal(fd.diskLine, "21.4 GB can come back");
  const ms = macStatus(m, m.mintCopiesAt);
  assert.equal(ms.safeToClean, SAFE, `Mac Status's Safe to clean ${Number(ms.safeToClean) / GB} GB`);
  assert.equal(ms.total.getBack, fd.total.getBack);
  assert.equal(figureOf(ms.search), figureOf(fd.diskLine), `Free Disk "${fd.diskLine}", Mac Status "${ms.search}"`);
});

test("F1: Mint's own Scan only, nothing kept in Raycast: Mac Status asks Mint's last Scan and shows what Free Disk lists", () => {
  const m = bareMac();
  // Mac Status first: nothing of Mint's last Scan is kept, so it asks `disk.saved` as Free Disk does.
  const ms = macStatus(m, m.mintCopiesAt);
  cacheMap().clear();
  const fd = freeDisk(m, m.mintCopiesAt);
  assert.equal(fd.diskLine, "21.4 GB can come back");
  assert.equal(ms.safeToClean, SAFE, `Mac Status's Safe to clean ${Number(ms.safeToClean) / GB} GB`);
  assert.equal(figureOf(ms.search), figureOf(fd.diskLine), `Free Disk "${fd.diskLine}", Mac Status "${ms.search}"`);
});

test("F1: while Mint's last Scan is on its way, neither screen shows a total of its own; Safe to clean waits", () => {
  const m = bareMac();
  const ms = macStatus(m, m.mintCopiesAt, { savedAsking: true });
  const fd = freeDisk(m, m.mintCopiesAt, { savedAsking: true });
  // Free Disk: "Reading Mint's last Scan…", no Disk line.
  assert.equal(fd.status.kind, "reading");
  assert.equal(fd.diskLine, undefined);
  // Mac Status: no total, never the Disk page's 49.7 GB.
  assert.equal(ms.total.getBack, undefined, `Mac Status's total ${Number(ms.total.getBack) / GB} GB`);
  assert.equal(ms.safeToClean, undefined);
  assert.equal(ms.search, "Asking Mint…");
  assert.equal(ms.noGroups, false, "Safe to clean reads … (asking), not —");
  assert.equal(ms.safeToCleanUnknown, false);
});

test("walk 9: opened right after a Scan in Mint, both show the Scan listed before it, at its own time, never acted on", () => {
  const at = bareMac().menuBar.at - 12 * MINUTE;
  const item = { ...bareMac().savedAnswer.sections![0].items[0], id: "B4", sizeBytes: 5 * GB, group: "rebuildable" };
  const disk = { sessionID: "", sections: [{ id: "s", title: "S", items: [item] }] } as never;
  const m = { ...bareMac(), listedBefore: { at, disk, safeOnly: false } };
  const fd = freeDisk(m, m.mintCopiesAt, { savedAsking: true });
  const ms = macStatus(m, m.mintCopiesAt, { savedAsking: true });
  assert.equal(bytesOf(fd.sections, "safeToClean"), 5 * GB);
  assert.equal(ms.safeToClean, 5 * GB);
  assert.equal(figureOf(ms.search), figureOf(fd.diskLine));
  assert.equal(fd.listedTime, at);
  assert.equal(ms.newestScan, at);
  assert.notEqual(fd.status.kind, "reading");
  assert.equal(fd.diskSession, undefined, "nothing can be cleaned with it");
  // Mint's answer takes its place.
  assert.equal(bytesOf(freeDisk(m, m.mintCopiesAt).sections, "safeToClean"), SAFE);
});

test("walk 9: Mac Status read again while open keeps Safe to clean, with its own time, until Mint answers", () => {
  const m = bareMac();
  const before = { at: m.menuBar.at - 12 * MINUTE, safeToCleanBytes: 4.6 * GB, parts: [] };
  const reading = macStatus(m, m.mintCopiesAt, { savedAsking: true, before });
  assert.equal(reading.safeToClean, before.safeToCleanBytes);
  assert.equal(reading.newestScan, before.at, "the old figure is never said to be the new Scan's");
  assert.notEqual(reading.search, "Asking Mint…");
  // Mint's answer takes its place.
  const read = macStatus(m, m.mintCopiesAt, { before });
  assert.equal(read.safeToClean, SAFE);
  assert.equal(read.newestScan, m.menuBar.at);
});

test("F1 with round 9's kept look: Optimizable X on both, and one total, X + the Safe to clean Free Disk lists", () => {
  const m = listedMac();
  // ↵ "Scan Optimizable" in Free Disk lands X, and the opening keeps the look alone.
  const landed = m.now - MINUTE;
  keepEffect(freeDisk(m, m.mintCopiesAt, { copiesData: copies, presentData: present, copiesDoneAt: landed }));
  const fd = freeDisk(m, landed);
  assert.equal(bytesOf(fd.sections, "optimizable"), X);
  assert.equal(fd.diskLine, "21.9 GB can come back");
  const ms = macStatus(m, landed);
  assert.equal(ms.total.optimizable, X);
  assert.equal(ms.safeToClean, SAFE, `Mac Status's Safe to clean ${Number(ms.safeToClean) / GB} GB`);
  assert.equal(figureOf(ms.search), figureOf(fd.diskLine), `Free Disk "${fd.diskLine}", Mac Status "${ms.search}"`);
  // The kept look, with nothing of Mint's last Scan kept: Mac Status asks it, and the two still agree.
  store.keepSaved("OTHER", m.savedAnswer);
  const bare = macStatus(m, landed);
  assert.equal(bare.safeToClean, SAFE);
  assert.equal(bare.total.getBack, X + SAFE);
});

test("F1: Mint's Disk page newer than the cached answer of Mint's last Scan: still the figure Free Disk lists", () => {
  const m = listedMac();
  // The page drew a Scan 5 min after the one `last-scan.json` holds: Free Disk lists `disk.saved`'s rows all the same.
  const later = { ...m, page: { ...m.page, at: m.page.at + 5 * MINUTE } };
  const fd = freeDisk(later, m.mintCopiesAt);
  assert.equal(bytesOf(fd.sections, "safeToClean"), SAFE);
  const ms = macStatus(later, m.mintCopiesAt);
  assert.equal(ms.safeToClean, SAFE);
  assert.equal(ms.total.getBack, fd.total.getBack);
});

// Yukun, 2026-12-22: Mint closed since its Scan of 12-18, both screens empty in Raycast ("如果用户在 APP 上已经扫描过了，
// 一进 Raycast 就不要再重新扫描"). Mint answers `disk.saved` for one day only (`LastScanStore.ttl`).
const DAYS = 24 * 60 * MINUTE;

/** The walk's Mac four days on: Mint has nothing to answer, and the Scan is still there to show. */
function closedMac(safeOnly: boolean): Mac {
  const m = bareMac();
  const at = m.menuBar.at - 4 * DAYS;
  const sections = safeOnly ? mintScan.sections.slice(0, 1) : mintScan.sections;
  return {
    ...m,
    savedAnswer: { ...m.savedAnswer, available: false, sessionID: "", sections: [], savedAt: "" },
    page: { ...m.page, at },
    menuBar: { ...m.menuBar, at },
    older: { at, disk: { sessionID: "", sections }, safeOnly },
  };
}

test("a Scan past its day: both screens show it with its age, before and after Mint answers, and nothing acts on it", () => {
  for (const savedAsking of [true, false]) {
    const m = closedMac(false);
    const disk = freeDisk(m, undefined, { savedAsking });
    assert.equal(bytesOf(disk.sections, "safeToClean"), SAFE, `asking: ${savedAsking}`);
    assert.equal(disk.status.kind, "older");
    assert.match(disk.search, /last Scan 4 days ago$/);
    assert.equal(disk.status.action, "Scan Again");
    // No session to send, so ↵ scans: `needsLook` reads this.
    assert.equal((disk as Record<string, unknown>).diskSession, undefined);
    const status = macStatus(m, undefined, { savedAsking });
    assert.equal(status.safeToClean, SAFE);
    assert.equal(status.safeToCleanPane.bytes, SAFE);
  }
});

test("read from Mint's file alone, only Safe to clean is said: no other bucket is called empty", () => {
  const disk = freeDisk(closedMac(true), undefined);
  const state = Object.fromEntries(disk.sections.map((section) => [section.key, section.state]));
  assert.equal(state.safeToClean, "rows");
  assert.equal(state.yours, "offer");
  assert.equal(bytesOf(disk.sections, "safeToClean"), SAFE);
});
