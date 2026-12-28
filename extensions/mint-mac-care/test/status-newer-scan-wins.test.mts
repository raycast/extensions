// Codex review 12-03 of round 4, R4-3: Mac Status took an older `disk.saved` figure over a newer Raycast one. Mint has
// an older saved Scan (Safe to clean 5 GB); Raycast scans (18.5 GB) and moves one Yours row; Mac Status reads the
// answer the move left, then asks `disk.saved` (the clean ended after the Raycast Scan), and `freshLook` took Mint's
// older Scan without comparing when the two Scans ran: 5 GB in Mac Status, 18.5 GB in Free Disk.
//
// What must hold: Mac Status and Free Disk read the same answer at the same moment, the newer Scan winning as Free Disk
// decides it (`keptUse`, round 4: Raycast's kept answer is acted on while Mint holds its session; past that, the newer
// of the two, Mint's on a tie). Free Disk had the same gap past Mint's 14 minutes: `listedSource` listed any answer of
// Mint's last Scan over the kept one, older or not. Both views' own expressions run here (`free-disk-view.mts`).
import assert from "node:assert/strict";
import test from "node:test";
import * as list from "../src/free-disk-list.ts";
import { bucketsOf, chipsOf, type DiskScan } from "../src/mint-panes.ts";
import { answerToKeep, canActOn, looksAgain, mintScannedSince, scanTimeOf } from "../src/recent-answer.ts";
import { type DiskClean } from "../src/disk-run.ts";
import {
  FREE_DISK_BODY,
  FREE_DISK_RENDER,
  GB,
  MAC_STATUS_BODY,
  bytesOf,
  copies,
  mintOlderScan,
  moveRun,
  moved,
  present,
  raycastScan,
  render,
  scanView,
  stateInitial,
  statusView,
  useMemo,
} from "./free-disk-view.mts";

const MINUTE = 60_000;
const VERSION = { capabilities: ["surface.groups.v1", "surface.optimizable.v1", "surface.saved.v1"] };

/**
 * The walk's Mac `scannedAgo` minutes after the Raycast Scan: the move went 2 min after it, and Mint's own last Scan ran
 * at `mintScanAt` (the menu bar keeps that time; `disk.saved` says when the clean rewrote the file).
 */
function macAt(scannedAgo: number, mintScanAt: (scanned: number) => number) {
  const now = Date.now();
  const scanned = now - scannedAgo * MINUTE;
  const ended = scanned + 2 * MINUTE;
  const keptAnswer = list.keptAfterRun(
    answerToKeep({
      at: scanned,
      disk: raycastScan,
      copies,
      present,
      partitioned: true,
      diskSession: "SCAN",
      copiesSpent: false,
    })!,
    moveRun(scanned + MINUTE, "/tmp/answer-MOVE.json"),
    { phase: "ended", answer: moved as DiskClean },
    ended,
  )!;
  const mintAt = mintScanAt(scanned);
  const menuBar = { at: mintAt, reclaimableBytes: 5 * GB };
  const savedAnswer = {
    available: true,
    sessionID: mintOlderScan.sessionID,
    sections: mintOlderScan.sections,
    savedAt: new Date(Math.max(mintAt, ended)).toISOString(),
    askedAt: now - 10_000,
  };
  return { now, scanned, ended, keptAnswer, menuBar, savedAnswer };
}

/** Free Disk opened now on that Mac: the view's own first values and render. */
function freeDisk(mac: ReturnType<typeof macAt>) {
  const opening = {
    keptOnOpen: list.keptOnOpen,
    readRecent: () => mac.keptAnswer,
    lastRunEnded: () => mac.ended,
    keptKey: "free-disk:2",
    restoredPhase: undefined,
    canActOn,
    savedRows: true,
    menuBar: mac.menuBar,
  };
  const opened = stateInitial<ReturnType<typeof list.keptOnOpen>>(scanView, "opened", opening, FREE_DISK_BODY);
  const openedActs = stateInitial<boolean>(scanView, "openedActs", { ...opening, opened }, FREE_DISK_BODY);
  const askSaved = stateInitial<boolean>(
    scanView,
    "askSaved",
    { savedRows: true, opened, openedActs, otherCommandsScan: list.otherCommandsScan },
    FREE_DISK_BODY,
  );
  let sessions = list.NO_SESSIONS;
  if (opened && openedActs)
    sessions = list.nextSessions(sessions, { kind: "kept", sessionID: opened.data.disk.sessionID });
  // `disk.saved` is asked when the kept answer cannot be acted on, and answers Mint's last Scan.
  if (askSaved)
    sessions = list.nextSessions(sessions, { kind: "saved", sessionID: "SAVED", askedAt: mac.now - 10_000 });
  return render(scanView, FREE_DISK_BODY, FREE_DISK_RENDER, {
    useMemo,
    keptUse: list.keptUse,
    keptGivesWay: list.keptGivesWay,
    lastRunEnded: () => mac.ended,
    listedSource: list.listedSource,
    sessionFor: list.sessionFor,
    sectionsOf: list.sectionsOf,
    bucketsOf,
    looksAgain,
    scanTimeOf,
    keptCopies: list.keptCopies,
    keptAlone: { current: undefined },
    saved: askSaved
      ? { data: mac.savedAnswer, isLoading: false, error: undefined }
      : { data: undefined, isLoading: true, error: undefined },
    keptSaved: undefined,
    askSaved,
    scan: { data: undefined, isLoading: false },
    copies: { data: undefined, isLoading: false },
    present: { data: undefined },
    lastScan: { current: undefined },
    opened,
    openedActs,
    sessions,
    kept: { current: opened },
    menuBar: mac.menuBar,
    look: { disk: false, copies: false },
    grouped: true,
    strike: { gone: new Set(), struck: new Set() },
    receipts: {},
    ticks: new Map(),
  });
}

/** Mac Status opened now on that Mac: its Disk figures, from the view's own expressions. */
function macStatus(mac: ReturnType<typeof macAt>) {
  // `newerFreeDiskLook`: the kept answer as Free Disk reads it, when newer than the Disk page's groups (none here).
  const kept = list.freeDiskFigures(
    list.keptOnOpen(mac.keptAnswer, mac.ended, undefined, mac.now),
    true,
    mintScannedSince(mac.scanned, mac.menuBar.at),
  );
  assert.ok(kept, "Mac Status reads the answer the move left");
  // Round 15 (F4): `lastStands` stands in only when Safe to clean's read failed; this read answers.
  const names = [
    ...["lookOf", "freeDiskActs", "freshFailed", "lastStands", "freshLook", "asking", "showOlder", "older"],
    ...["lookOfOlder", "olderLook", "cleaned", "holds", "heldLook", "shownLook", "safe", "safeToClean", "groupsAt"],
  ];
  return render(statusView, MAC_STATUS_BODY, names, {
    ...list,
    bucketsOf,
    chipsOf,
    savedRows: true,
    askSaved: true,
    scanTimeOf,
    pageOptimizable: () => undefined,
    version: VERSION,
    menuBar: mac.menuBar,
    // The clean ended after the Raycast Scan: Mac Status asks `disk.saved`, which answers Mint's last Scan.
    fresh: { data: { ...mac.savedAnswer, stamp: "S" }, isLoading: false },
    keptLook: undefined,
    lastLook: undefined,
    before: undefined,
    running: undefined,
    runEnded: mac.ended,
    freeDisk: kept,
    figuresFrom: kept.at,
    groups: undefined,
    pageAt: undefined,
    saved: undefined,
    copiesAt: undefined,
  });
}

const THREE_HOURS = 180 * MINUTE;

test("R4-3: within Mint's 14 minutes, Mac Status shows the Raycast Scan Free Disk acts on, not Mint's older one", () => {
  const mac = macAt(5, (scanned) => scanned - THREE_HOURS);
  const disk = freeDisk(mac);
  assert.equal(disk.source, "kept");
  assert.equal(bytesOf(disk.sections, "safeToClean"), 18.5 * GB);
  const status = macStatus(mac);
  assert.equal(status.safeToClean, 18.5 * GB, `Mac Status shows ${Number(status.safeToClean) / GB} GB`);
  assert.equal(status.freshLook, undefined);
});

test("R4-3: past Mint's 14 minutes, both show the newer Raycast Scan over Mint's older last Scan", () => {
  const mac = macAt(20, (scanned) => scanned - THREE_HOURS);
  const disk = freeDisk(mac);
  assert.equal(disk.source, "kept", `Free Disk lists ${String(disk.source)}: Mint's last Scan from 3 h before`);
  assert.equal(bytesOf(disk.sections, "safeToClean"), 18.5 * GB);
  // Shown, not acted on: ↵ scans again.
  assert.equal(disk.keptActs, false);
  assert.equal(disk.diskSession, null);
  const status = macStatus(mac);
  assert.equal(status.safeToClean, 18.5 * GB);
  assert.equal(status.groupsAt, mac.scanned);
});

test("R4-3: when Mint's last Scan is the newer one, both show it, within Mint's 14 minutes of the Raycast Scan too", () => {
  // Mint scanned 10 min after the Raycast Scan (its hourly look, or the person in Mint's window).
  const later = macAt(20, (scanned) => scanned + 10 * MINUTE);
  const disk = freeDisk(later);
  assert.equal(disk.source, "saved");
  assert.equal(bytesOf(disk.sections, "safeToClean"), 5 * GB);
  assert.equal(disk.diskSession, "SAVED");
  assert.equal(macStatus(later).safeToClean, 5 * GB);
  // Until 2026-12-22 Free Disk acted on the Raycast Scan for its 14 minutes and never asked for the newer one, so a
  // Scan in Mint was not in Raycast ("如果用户在 APP 上已经扫描过了 … 就不要再重新扫描"). Now it is asked, listed and
  // acted on with its own session.
  const soon = macAt(12, (scanned) => scanned + 10 * MINUTE);
  const newer = freeDisk(soon);
  assert.equal(newer.source, "saved");
  assert.equal(bytesOf(newer.sections, "safeToClean"), 5 * GB);
  assert.equal(newer.diskSession, "SAVED");
  assert.equal(macStatus(soon).safeToClean, 5 * GB);
});

test("R4-3: the same look written twice (a Scan, then the clean's save) is Mint's, in both views", () => {
  // Mint's last Scan is the Raycast Scan itself (Mint saved it, then the move pruned it): Mint's own session.
  const same = macAt(20, (scanned) => scanned);
  const disk = freeDisk(same);
  assert.equal(disk.source, "saved");
  const status = macStatus(same);
  assert.ok(status.freshLook, "Mac Status reads Mint's last Scan");
  assert.equal(status.safeToClean, bytesOf(disk.sections, "safeToClean"));
});

test("R4-3: Mac Status with no kept answer takes Mint's last Scan as asked, else the cached one, whatever the Disk page's time (round 11)", () => {
  const scan: DiskScan = mintOlderScan;
  const look = (at: number) => ({ at, safeToCleanBytes: 5 * GB, sections: scan.sections });
  const now = Date.now();
  const lookOf = list.statusSavedLook;
  assert.equal(typeof lookOf, "function");
  assert.equal(lookOf({ now, asked: look(now - MINUTE) })?.at, now - MINUTE);
  assert.equal(lookOf({ now, cached: look(now - 2 * MINUTE) })?.at, now - 2 * MINUTE);
  // Round 11 (VM walk 5 F1): Free Disk lists Mint's last Scan whatever the Disk page's time, so Mac Status takes it too;
  // before, a cached answer no newer than the page gave way to the page's grouping (49.7 GB over the 17.4 GB listed).
  assert.equal(lookOf({ now, asked: look(now - MINUTE), cached: look(now - 4 * MINUTE) })?.at, now - MINUTE);
  assert.equal(lookOf({ now, cached: look(now - 4 * MINUTE) })?.at, now - 4 * MINUTE);
});

test("R4-3 with C-F9: after a clean leaves a chosen row Mint's next session lacks, Mint's last Scan asked again is listed when it is the same look, never an older one", () => {
  // Free Disk acts on the kept answer, a clean is held back in part, and Mint's last Scan is asked again in this
  // opening (`askSavedAgain`). The kept answer's session is spent.
  const draw = (mac: ReturnType<typeof macAt>) => {
    const opened = list.keptOnOpen(mac.keptAnswer, mac.ended, undefined, mac.now - 10 * MINUTE);
    const sessions = [
      { kind: "kept", sessionID: "NEXT" },
      { kind: "sent", source: "kept" },
      { kind: "cleaned", source: "kept", next: "LATER", fresh: true },
      { kind: "saved", sessionID: "SAVED", askedAt: mac.now - 5_000 },
    ].reduce((state, event) => list.nextSessions(state, event as list.DiskSessionEvent), list.NO_SESSIONS);
    return render(scanView, FREE_DISK_BODY, FREE_DISK_RENDER, {
      useMemo,
      keptUse: list.keptUse,
      keptGivesWay: list.keptGivesWay,
      lastRunEnded: () => mac.ended,
      listedSource: list.listedSource,
      sessionFor: list.sessionFor,
      sectionsOf: list.sectionsOf,
      bucketsOf,
      looksAgain,
      scanTimeOf,
      keptCopies: list.keptCopies,
      keptAlone: { current: undefined },
      saved: { data: mac.savedAnswer, isLoading: false, error: undefined },
      keptSaved: undefined,
      askSaved: false,
      scan: { data: undefined, isLoading: false },
      copies: { data: undefined, isLoading: false },
      present: { data: undefined },
      lastScan: { current: undefined },
      opened,
      openedActs: true,
      sessions,
      kept: { current: opened },
      menuBar: mac.menuBar,
      look: { disk: false, copies: false },
      grouped: true,
      strike: { gone: new Set(), struck: new Set() },
      receipts: {},
      ticks: new Map(),
    });
  };
  // Mint's last Scan is the Raycast Scan, saved by Mint and pruned by the clean: listed, with Mint's own session.
  const same = draw(macAt(12, (scanned) => scanned));
  assert.equal(same.source, "saved");
  assert.equal(same.diskSession, "SAVED");
  // Mint's last Scan is from 3 h before: the Raycast Scan stays listed, nothing is offered that ↵ could not send.
  const older = draw(macAt(12, (scanned) => scanned - THREE_HOURS));
  assert.equal(older.source, "kept");
  assert.equal(bytesOf(older.sections, "safeToClean"), 18.5 * GB);
  assert.equal(older.diskSession, null);
});
