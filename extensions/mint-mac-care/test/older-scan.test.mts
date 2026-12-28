import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync, utimesSync } from "node:fs";
import { register } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { mintScannedSince } from "../src/recent-answer.ts";
import { bucketsOf, type DiskScan } from "../src/mint-panes.ts";
import * as list from "../src/free-disk-list.ts";
import { FREE_DISK_BODY, MAC_STATUS_BODY, scanView, statusView } from "./free-disk-view.mts";

// Yukun, 2026-12-22: "如果用户在 APP 上已经扫描过了，一进 Raycast 就不要再重新扫描". On her Mac that day Mint was closed and
// its last Scan was 3 days old: Mint answers `disk.saved` for one day, so Free Disk opened on "Scan to see what can
// come back" and Mac Status on "—".

// The views read `~/Library/Application Support/Mint`: a home of the test's own, never the person's.
const home = mkdtempSync(join(tmpdir(), "mint-older-"));
process.env.HOME = home;
assert.equal(homedir(), home, "the test reads its own home");
const support = join(home, "Library", "Application Support", "Mint");
mkdirSync(support, { recursive: true });
register("./raycast-api-hook.mjs", import.meta.url);
const store = await import("../src/recent-store.ts");
const older = await import("../src/older-scan.ts");
const { lastScanStamp } = await import("../src/mint-saved.ts");

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const NOW = Date.now();
const file = (name: string) => {
  const path = join(home, name);
  writeFileSync(path, "x");
  return path;
};
const derived = file("DerivedData");
const pnpm = file("pnpm");
const disk = file("vm.img");

/** `last-scan.json` as Mint writes it, saved at `at`. */
function mintSaved(at: number, items = fileItems()) {
  const path = join(support, "last-scan.json");
  writeFileSync(path, JSON.stringify({ savedAt: new Date(at).toISOString(), labelLanguage: "en", result: { items } }));
  utimesSync(path, at / 1000, at / 1000);
}
const fileItems = () => [
  {
    id: "a",
    path: derived,
    label: "Xcode DerivedData",
    sizeBytes: 2_000,
    category: "dev-caches",
    sourceDisplayName: "Xcode",
    maxRecommendedAction: "trash",
  },
  { id: "b", path: pnpm, label: "pnpm store", sizeBytes: 500, category: "dev-caches", maxRecommendedAction: "trash" },
  // The Disk page's verdict on this row is not in the file.
  {
    id: "c",
    path: disk,
    label: "A virtual machine",
    sizeBytes: 26_000,
    category: "dev-caches",
    maxRecommendedAction: "review",
  },
  {
    id: "d",
    path: join(home, "gone"),
    label: "Cleaned since",
    sizeBytes: 900,
    category: "app-caches",
    maxRecommendedAction: "trash",
  },
];
const scanOf = (sessionID: string, path: string, sizeBytes: number): DiskScan =>
  ({
    sessionID,
    sections: [
      {
        id: "recommended",
        title: "Safe to clean",
        items: [
          { id: path, label: "row", path, sizeBytes, defaultSelected: true, tier: "recommended", group: "rebuildable" },
        ],
      },
    ],
  }) as unknown as DiskScan;
const safeBytes = (scan: DiskScan) =>
  bucketsOf(scan, undefined, true, undefined, true).find((bucket) => bucket.key === "safeToClean")?.bytes;

test("Mint's last Scan is 3 days old and Raycast never listed it: its Safe to clean is shown, with the Scan's own time", () => {
  mintSaved(NOW - 3 * DAY);
  assert.equal(older.savedPastItsDay(NOW), true, "nothing to wait for: Mint answers for one day");
  const shown = older.readOlderScan("free-disk:2", NOW)!;
  assert.ok(shown, "the Scan is listed");
  assert.equal(Math.round((NOW - shown.at) / DAY), 3);
  // Only what Mint itself would clean, and only what is still there: never the virtual machine as Safe to clean.
  assert.equal(safeBytes(shown.disk), 2_500);
  assert.equal(shown.safeOnly, true);
  // Nothing can be sent with it.
  assert.equal(shown.disk.sessionID, "");
});

test("a Scan Raycast listed while Mint answered for it stays whole past its day, less what has gone", () => {
  mintSaved(NOW - 2 * DAY);
  const whole = scanOf("OLD", disk, 26_000);
  whole.sections[0].items.push({ ...whole.sections[0].items[0], id: "gone", path: join(home, "gone") });
  store.keepSaved(lastScanStamp(), {
    available: true,
    savedAt: new Date(NOW - 2 * DAY).toISOString(),
    sessionID: "OLD",
    sections: whole.sections,
  });
  const shown = older.readOlderScan("free-disk:2", NOW)!;
  assert.equal(shown.safeOnly, false);
  assert.equal(safeBytes(shown.disk), 26_000);
  assert.equal(shown.disk.sessionID, "", "Mint let that review go long ago");
  // Mint wrote its file again since (a Scan, a clean): the kept rows are another Scan's, and are not shown.
  mintSaved(NOW - 2 * DAY + 5 * MINUTE);
  assert.equal(older.readOlderScan("free-disk:2", NOW)!.safeOnly, true);
});

test("Raycast's own Scan past its hour is shown when it is the newest, never one from before a clean", () => {
  const at = NOW - 3 * 60 * MINUTE;
  store.keepRecent("free-disk:2", { at, data: { disk: scanOf("RC", derived, 7_000) } });
  const shown = older.readOlderScan("free-disk:2", NOW)!;
  assert.equal(shown.at, at);
  assert.equal(safeBytes(shown.disk), 7_000);
  store.forgetRecent("free-disk:2");
});

test("no Scan, a broken file, a Scan with nothing left, one from last month: nothing is shown", () => {
  const pick = (input: Partial<Parameters<typeof older.pickOlder>[0]>) =>
    older.pickOlder({ now: NOW, file: () => undefined, stillThere: () => true, ...input });
  assert.equal(pick({}), undefined);
  for (const broken of [null, 3, {}, { savedAt: "soon", result: { items: [] } }, { savedAt: new Date().toISOString() }])
    assert.equal(older.safeRowsFromFile(broken), undefined);
  const scan = { at: NOW - 2 * DAY, disk: scanOf("X", derived, 1) };
  assert.ok(pick({ saved: scan }));
  assert.equal(pick({ saved: scan, stillThere: () => false }), undefined);
  assert.equal(pick({ saved: { ...scan, at: NOW - 31 * DAY } }), undefined);
  assert.equal(pick({ saved: { ...scan, at: NOW + DAY } }), undefined, "a clock that went back");
});

test("a broken or older kept entry is let go when Free Disk or Mac Status opens, never read into a throw", () => {
  // raycast/extensions #35803, 0xdhrv's review: `{ at, data: { copies } }` threw "reading 'sections'" in both commands.
  const at = NOW - 3 * 60 * MINUTE;
  mintSaved(NOW - 3 * DAY);
  store.keepSaved("another file", { available: false });
  const without = older.readOlderScan("free-disk:2", NOW);
  assert.ok(without, "Mint's own last Scan");
  const broken = [
    { copies: { files: [] } },
    { disk: null },
    { disk: {} },
    { disk: { sections: {} } },
    { disk: { sessionID: "S", sections: [null] } },
    { disk: { sessionID: "S", sections: [{ id: "recommended", title: "Safe to clean" }] } },
  ];
  for (const data of broken) {
    store.keepRecent("free-disk:2", { at, data });
    assert.deepEqual(older.readOlderScan("free-disk:2", NOW), without, `${JSON.stringify(data)}: the next Scan known`);
    assert.equal(older.readListedBefore("free-disk:2", NOW), undefined);
    // An Optimize that ends over such an entry leaves nothing that throws either.
    store.dropKeptCopies();
    assert.deepEqual(older.readOlderScan("free-disk:2", NOW), without);
  }
  store.forgetRecent("free-disk:2");
  // The answer kept of Mint's own last Scan, the same.
  store.keepSaved(lastScanStamp(), {
    available: true,
    savedAt: new Date(NOW - 3 * DAY).toISOString(),
    sections: [{ id: "recommended" }],
  });
  assert.doesNotThrow(() => older.readOlderScan("free-disk:2", NOW));
  assert.equal(older.readListedBefore("free-disk:2", NOW), undefined);
  store.keepSaved("another file", { available: false });
});

test("Mint's answer that a Scan is past its day never empties what was kept of that Scan: every opening lists the same", () => {
  mintSaved(NOW - 2 * DAY);
  const stamp = lastScanStamp();
  store.keepSaved(stamp, {
    available: true,
    savedAt: new Date(NOW - 2 * DAY).toISOString(),
    sessionID: "S",
    sections: scanOf("", disk, 26_000).sections,
  });
  store.keepSaved(stamp, { available: false });
  const shown = older.readOlderScan("free-disk:none", NOW)!;
  assert.deepEqual([safeBytes(shown.disk), shown.safeOnly], [26_000, false]);
  // Another Scan Mint has nothing of: what the earlier one listed goes.
  store.keepSaved("another file", { available: false });
  assert.equal(store.readLastSaved(), undefined);
});

test("while Mint reads its newer Scan, what was listed before it is shown: the newer of the two, never from before a clean", () => {
  mintSaved(NOW - MINUTE);
  store.keepSaved("an earlier file", {
    available: true,
    savedAt: new Date(NOW - 20 * MINUTE).toISOString(),
    sessionID: "held by Mint",
    sections: scanOf("", derived, 7_000).sections,
  });
  const shown = older.readListedBefore("free-disk:none", NOW)!;
  assert.equal(safeBytes(shown.disk), 7_000);
  assert.equal(Math.round((NOW - shown.at) / MINUTE), 20, "its own time, not the new Scan's");
  assert.equal(shown.disk.sessionID, "", "never acted on");
  // Mint's file holds a part of Safe to clean only: with nothing listed before, nothing is shown from it.
  store.keepSaved("the new file", { available: false });
  assert.equal(older.readListedBefore("free-disk:none", NOW), undefined);
});

test("a Scan in Mint after one in Raycast is the last Scan at once; Mint's own copy of the same Scan is not newer", () => {
  assert.equal(mintScannedSince(NOW, NOW + 10 * MINUTE), true);
  // Half a minute after Raycast's own (VM walk 9): a new Scan, not the same one.
  assert.equal(mintScannedSince(NOW, NOW + 30_000), true);
  assert.equal(mintScannedSince(NOW, NOW - 3_000), false);
  assert.equal(mintScannedSince(NOW, NOW + 1_000), false);
  assert.equal(mintScannedSince(NOW, undefined), false);
  const kept = { at: NOW, data: { disk: scanOf("RC", derived, 7_000) } } as list.KeptAnswer;
  assert.equal(list.freeDiskFigures(kept, true)?.session, "RC");
  assert.equal(list.freeDiskFigures(kept, true, true)?.session, undefined, "Mac Status reads it as Free Disk does");
});

test("no command starts a Disk Scan by opening: the looks start as a followed one or not at all", () => {
  const freeDisk = scanView.slice(FREE_DISK_BODY);
  assert.match(
    freeDisk,
    /useState<Look>\(\{ disk: Boolean\(followed\.disk\), copies: Boolean\(followed\.copies\) \}\)/,
  );
  assert.match(freeDisk, /execute: look\.disk,/);
  assert.match(freeDisk, /execute: look\.copies,/);
  assert.doesNotMatch(statusView.slice(MAC_STATUS_BODY), /action: "disk\.scan"/);
  // Both show the older Scan by the same rule, and Free Disk never while it follows a clean.
  assert.match(freeDisk, /const showOlder = savedRows && !source && !restored;/);
  assert.match(statusView, /const showOlder = savedRows && !freshLook && !freeDisk && !diskRun && !asking;/);
});

test("rows whose file went since the Scan leave an open list; Mint's Keep is left as Mint lists it", () => {
  const scan = scanOf("S", derived, 1);
  scan.sections[0].items.push({ ...scan.sections[0].items[0], id: "gone", path: join(home, "gone") });
  assert.deepEqual(older.vanishedRows(scan), ["gone"]);
});
