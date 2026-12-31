// VM walk 3 12-03 W3-DA: Free Disk ↵ Scan found 34.8 GB in a guest whose Mint window had never scanned; one Yours
// item went to the Trash; then Mac Status read "Nothing to free right now · last Scan 4 min ago" and Free Disk "Last
// Scan 8 min ago" in its search bar beside "— no Scan yet" and "Items found 0" in its pane. Mint's `disk.saved`
// answered `available: false`: the Raycast Scan never became Mint's last Scan, the move made Free Disk forget the
// answer it acted on, and there was nothing else to list.
//
// What must hold (docs/decisions/raycast.md 2026-11-12, "Open on the last answer": Free Disk shows its last answer for
// an hour and acts on it for 14 min): after a Raycast Scan and a move, Free Disk and Mac Status list that answer less
// what moved, whether or not Mint has a last Scan of its own; one state on screen; nothing kept past the hour; past
// 14 min it is shown, not acted on. Each test calls what the commands decide.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import * as list from "../src/free-disk-list.ts";
import * as saved from "../src/mint-saved.ts";
import {
  NO_SESSIONS,
  cleanPlan,
  freeDiskStatus,
  listedSource,
  nextSessions,
  sectionsOf,
} from "../src/free-disk-list.ts";
import { SCAN_ROW, freeableBytes, paneActions, paneFacts, scanSummary } from "../src/free-disk-panes.ts";
import { bucketsOf, type DiskScan, type OptimizePresent, type OptimizeScan } from "../src/mint-panes.ts";
import { parseDiskRun, type DiskClean, type DiskRun } from "../src/disk-run.ts";
import { answerToKeep, canActOn, scanTimeOf } from "../src/recent-answer.ts";

// The walk's Mac, in small: Optimizable 4.5 GB, Safe to clean 18.5 GB, Yours 11.8 GB, Keep 2.4 GB.
const GB = 1_000_000_000;
const TICKETS = "/Users/y/Downloads/Concert tickets.pdf";
type Item = DiskScan["sections"][number]["items"][number];
const item = (id: string, label: string, path: string, sizeBytes: number, group: string): Item => ({
  id,
  label,
  path,
  sizeBytes,
  defaultSelected: group === "rebuildable",
  tier: group === "rebuildable" ? "recommended" : "needs-review",
  group,
});
const scan: DiskScan = {
  sessionID: "SCAN",
  sections: [
    {
      id: "caches",
      title: "Caches",
      items: [
        item("C1", "Xcode DerivedData", "/Users/y/Library/Developer/Xcode/DerivedData", 12 * GB, "rebuildable"),
        item("C2", "npm cache", "/Users/y/.npm/_cacache", 6.5 * GB, "rebuildable"),
      ],
    },
    {
      id: "downloads",
      title: "Downloads",
      items: [
        item("Y1", "Windows11_InsiderPreview_ARM64.iso", "/Users/y/Downloads/Windows11.iso", 6 * GB, "clutter"),
        item("Y2", "Ubuntu 24.04 desktop arm64.iso", "/Users/y/Downloads/Ubuntu.iso", 5.8 * GB, "clutter"),
        item("Y3", "Concert tickets.pdf", TICKETS, 1_800_000, "clutter"),
      ],
    },
    {
      id: "keep",
      title: "Photos",
      items: [item("K1", "Photos Library", "/Users/y/Pictures/Photos Library.photoslibrary", 2.4 * GB, "personal")],
    },
  ],
};
const copies: OptimizeScan = {
  sessionID: "COPIES",
  includesCompressions: true,
  items: [
    {
      id: "P1",
      path: "/Users/y/Movies/clip.mov",
      estimatedSavingBytes: 4.5 * GB,
      kind: "compression",
      reason: "Not opened in 90 days",
    },
  ],
};
const present: OptimizePresent = { offeredItemIDs: ["P1"], supersededDiskItemIDs: [] };

// Guest times (UTC): the Scan answered 17:20, the move 17:22:22 to 17:22:26, Mac Status 17:25:30, Free Disk 17:28:20.
const at = (minutes: number, seconds = 0) => Date.UTC(2026, 11, 3, 17, minutes, seconds);
const SCANNED = at(20);
const ENDED = at(22, 26);
/** Mint's menu bar after the move: the Scan's time, and the 0 B its clean wrote from an empty queue. */
const MENU_BAR = { at: SCANNED, reclaimableBytes: 0 };

/** What Free Disk kept when its Scan answered (the view's own rule), the move it ran, and Mint's answer to it. */
const keptScan = () =>
  answerToKeep({
    at: SCANNED,
    disk: scan,
    copies,
    present,
    partitioned: true,
    diskSession: "SCAN",
    copiesSpent: false,
  })!;
const move: DiskRun = {
  token: "MOVE",
  key: "yours",
  verb: "Moving to the Trash",
  rows: [{ id: "Y3", path: TICKETS, bytes: 1_800_000 }],
  permanent: false,
  startedAt: at(22, 22),
  answerFile: "/tmp/answer-MOVE.json",
  ...({ sessionID: "SCAN" } as object),
};
const moved: DiskClean = {
  cleanedCount: 1,
  failedCount: 0,
  movedToTrashBytes: 1_800_000,
  permanentlyDeletedBytes: 0,
  blockedCount: 0,
  nextSessionID: "NEXT",
};
const ended = (answer: DiskClean = moved) => ({ phase: "ended" as const, answer: { ok: true, ...answer } });

/** The answer as the move left it, written where Free Disk keeps it. */
const afterMove = () => list.keptAfterRun(keptScan(), move, ended(), ENDED);

/** Free Disk as an opening at `now` draws it from what it keeps, with Mint's last Scan as `disk.saved` answered. */
function freeDiskAt(now: number, mintSaved: "none" | { scan: DiskScan; savedAt: number } = "none", kept = afterMove()) {
  const opened = list.keptOnOpen(kept, ENDED, undefined, now);
  const session = opened?.data.disk.sessionID;
  const savedAnswer = mintSaved === "none" ? undefined : mintSaved;
  // Mint's last Scan is asked only when the kept answer cannot be acted on (the view's `askSaved`).
  const asked = !(opened && canActOn(opened, now) && session);
  const how = list.keptUse({
    now,
    at: opened?.at,
    session,
    saved: !asked || !savedAnswer ? "none" : { at: scanTimeOf(savedAnswer.savedAt, MENU_BAR.at) },
  });
  let sessions =
    opened && how === "act" && session ? nextSessions(NO_SESSIONS, { kind: "kept", sessionID: session }) : NO_SESSIONS;
  if (asked && savedAnswer)
    sessions = nextSessions(sessions, { kind: "saved", sessionID: savedAnswer.scan.sessionID, askedAt: now });
  const source = listedSource({
    scan: false,
    saved: Boolean(asked && savedAnswer),
    savedLive: Boolean(asked && savedAnswer),
    kept: how !== undefined,
    sessions,
  });
  const disk = source === "kept" ? opened?.data.disk : source === "saved" ? savedAnswer?.scan : undefined;
  const hourKept = opened;
  const buckets = bucketsOf(disk, hourKept?.data.copies, true, hourKept?.data.present, true);
  const sections = sectionsOf(
    buckets.map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: bucket.key === "optimizable" ? Boolean(hourKept?.data.copies) : Boolean(disk),
      receipt: false,
    })),
    "all",
    new Map(),
  );
  const listed = Boolean(disk || hourKept?.data.copies);
  const listedAt =
    source === "kept"
      ? opened?.at
      : source === "saved" && savedAnswer
        ? scanTimeOf(savedAnswer.savedAt, MENU_BAR.at)
        : undefined;
  const shownAt = list.shownScanAt(listed, listedAt, MENU_BAR.at);
  const status = freeDiskStatus({
    now,
    reading: false,
    receipts: [],
    listedAt: shownAt,
    listed,
    freeable: freeableBytes(sections),
  });
  const itemsFound = sections.reduce((sum, section) => sum + section.rows.length, 0);
  const summary = scanSummary({ status, sections, now, listedAt: shownAt, scanning: {}, receipts: {} });
  const facts = paneFacts(SCAN_ROW, { now, listedAt: shownAt, scanning: false, itemsFound });
  const ready = list.sessionFor(source, sessions, how === "act");
  return { opened, how, source, sections, status, summary, facts, ready };
}

const fact = (facts: Array<{ title: string; text?: string }>, title: string) =>
  facts.find((one) => one.title === title)?.text;
const titles = (section: { rows: Array<{ entry: { title: string } }> } | undefined) =>
  section?.rows.map((row) => row.entry.title) ?? [];

// ------------------------------------------------------------------------------------------------------------------

test("W3-DA: after a Raycast Scan and a move, with no Scan of Mint's own, Free Disk lists the answer less what moved and acts on it", () => {
  const now = at(28, 20);
  const view = freeDiskAt(now, "none");
  assert.ok(view.opened, "the answer that was acted on is still kept 8 min after its Scan");
  assert.equal(view.how, "act");
  assert.equal(view.source, "kept");
  // ↵ sends the session Mint left for the rows the move did not name.
  assert.equal(view.ready, "NEXT");
  const yours = view.sections.find((section) => section.key === "yours");
  assert.deepEqual(titles(yours), ["Windows11_InsiderPreview_ARM64.iso", "Ubuntu 24.04 desktop arm64.iso"]);
  assert.deepEqual(titles(view.sections.find((section) => section.key === "safeToClean")), [
    "Xcode DerivedData",
    "npm cache",
  ]);
  assert.equal(view.sections.find((section) => section.key === "optimizable")?.state, "rows");
  // The search bar, the Scan row and its pane say one thing: the Disk total, Optimizable 4.5 + Safe to clean 18.5
  // (V-T1, 12-03: Yours' 11.8 GB is its own figure, out of it).
  assert.equal(view.status.kind, "fresh");
  assert.equal(view.status.title, "Last Scan 8 min ago");
  assert.equal(view.status.placeholder, "23.0 GB can come back · last Scan 8 min ago");
  assert.equal(view.summary.figure, "23.0 GB");
  assert.equal(view.summary.caption, "can come back");
  assert.equal(fact(view.facts, "Last Scan"), "8 min ago");
  assert.equal(fact(view.facts, "Items found"), "6");
  // ↵ on Safe to clean cleans its two rows with that session, as before the move.
  const safe = view.sections.find((section) => section.key === "safeToClean")!;
  const part = cleanPlan([safe])[0];
  assert.equal(part?.entries.length, 2);
  assert.equal(
    paneActions("safeToClean", { section: safe, part, busy: false, lookOn: false, ownLook: false, needsLook: false })[0]
      ?.title,
    "Clean 2 Items",
  );
});

test("W3-DA: the same with Mint's last Scan there (today's path): within 14 min the answer acted on is listed, and past them Mint's last Scan with its own session", () => {
  // Mint wrote the Scan and then the move's prune (`LastScanStore.save` on the clean, 17:22:26).
  const mintScan: DiskScan = {
    sessionID: "SAVED",
    sections: scan.sections.map((section) => ({
      ...section,
      items: section.items.filter((one) => one.path !== TICKETS).map((one) => ({ ...one, id: `S-${one.id}` })),
    })),
  };
  const soon = freeDiskAt(at(28, 20), { scan: mintScan, savedAt: ENDED });
  assert.equal(soon.source, "kept");
  assert.equal(soon.ready, "NEXT");
  assert.deepEqual(titles(soon.sections.find((section) => section.key === "yours")), [
    "Windows11_InsiderPreview_ARM64.iso",
    "Ubuntu 24.04 desktop arm64.iso",
  ]);
  // 20 min after the Scan: the same look in Mint's last Scan, which Mint can act on, is listed with its session.
  const later = freeDiskAt(at(40), { scan: mintScan, savedAt: ENDED });
  assert.equal(later.source, "saved");
  assert.equal(later.ready, "SAVED");
  assert.deepEqual(titles(later.sections.find((section) => section.key === "yours")), [
    "Windows11_InsiderPreview_ARM64.iso",
    "Ubuntu 24.04 desktop arm64.iso",
  ]);
  assert.equal(later.status.title, "Last Scan 20 min ago");
  assert.equal(fact(later.facts, "Last Scan"), "20 min ago");
});

test("W3-DA: past 14 min and inside the hour the answer is shown, not acted on: ↵ scans again", () => {
  const view = freeDiskAt(at(40), "none");
  assert.equal(view.how, "show");
  assert.equal(view.source, "kept");
  // No session is sent once Mint no longer holds it.
  assert.equal(view.ready, null);
  assert.equal(view.status.kind, "fresh");
  assert.equal(view.status.title, "Last Scan 20 min ago");
  assert.equal(view.status.placeholder, "23.0 GB can come back · last Scan 20 min ago");
  const safe = view.sections.find((section) => section.key === "safeToClean")!;
  assert.equal(safe.rows.length, 2);
  // The view holds a bucket whose rows have no session (`needsLook`): ↵ is its Scan, never a clean.
  const held = cleanPlan([safe], () => !view.ready)[0];
  assert.equal(held, undefined);
  assert.equal(
    paneActions("safeToClean", {
      section: safe,
      part: held,
      busy: false,
      lookOn: false,
      ownLook: false,
      needsLook: true,
    })[0]?.title,
    "Scan Safe to Clean",
  );
});

test("W3-DA: past the hour nothing is kept, and the one state says so once and offers the Scan", () => {
  const view = freeDiskAt(at(20) + 61 * 60_000, "none");
  assert.equal(view.opened, undefined);
  assert.equal(view.source, undefined);
  assert.equal(view.status.kind, "none");
  // Mint's menu bar knows a Scan, but nothing of it can be listed: no "Last Scan ‹time›" beside "no Scan yet".
  assert.equal(view.status.title, "Scan to see what can come back");
  assert.equal(view.status.placeholder, "Scan to see what can come back");
  assert.equal(view.status.action, "Scan");
  assert.equal(view.summary.caption, "nothing to show yet");
  assert.equal(fact(view.facts, "Last Scan"), "none yet");
  assert.equal(fact(view.facts, "Items found"), "0");
});

test('W3-DA: the Scan row never says "Last Scan ‹time›" when nothing is listed, whatever time it is handed', () => {
  // Today's view handed the menu bar's time to every place; the status put it in the title and search bar.
  const now = at(28, 20);
  const status = freeDiskStatus({
    now,
    reading: false,
    receipts: [],
    listedAt: MENU_BAR.at,
    listed: false,
    freeable: 0,
  });
  const summary = scanSummary({ status, sections: [], now, listedAt: MENU_BAR.at, scanning: {}, receipts: {} });
  assert.equal(summary.caption, "nothing to show yet");
  assert.doesNotMatch(status.title, /Last Scan/);
  assert.doesNotMatch(status.placeholder, /Last Scan/);
  assert.doesNotMatch(status.navigationTitle, /last Scan/);
  assert.equal(status.action, "Scan");
  // The time the facts are handed comes from what is listed, so the Scan row's facts agree.
  assert.equal(list.shownScanAt(false, undefined, MENU_BAR.at), undefined);
  assert.equal(list.shownScanAt(true, undefined, MENU_BAR.at), MENU_BAR.at);
  assert.equal(list.shownScanAt(true, SCANNED + 1, MENU_BAR.at), SCANNED + 1);
});

// What the move leaves, wherever it ends ----------------------------------------------------------------------------

test("a move leaves the answer less the rows that went, its Scan's time, and Mint's next session when it was sent with that answer's", () => {
  const kept = afterMove()!;
  assert.equal(kept.at, SCANNED);
  assert.equal(kept.prunedAt, ENDED);
  assert.equal(kept.data.disk.sessionID, "NEXT");
  assert.deepEqual(
    kept.data.disk.sections.flatMap((section) => section.items.map((one) => one.id)),
    ["C1", "C2", "Y1", "Y2", "K1"],
  );
  // The copies are untouched by a move.
  assert.equal(kept.data.copies, copies);
  // A clean that ended after it hides it again, until that clean takes its own rows out of it.
  assert.equal(list.keptSince(kept, ENDED), kept);
  assert.equal(list.keptSince(kept, ENDED + 1), undefined);
  assert.equal(list.keptSince(keptScan(), ENDED), undefined);
  // The session is kept where the run says which one it sent: Free Disk writes it, the store reads it back.
  assert.equal(
    (parseDiskRun(JSON.parse(JSON.stringify(move))) as { sessionID?: string } | undefined)?.sessionID,
    "SCAN",
  );
});

test("a clean sent with another answer's session takes its rows out by path and leaves this answer's session", () => {
  const fromSaved = { ...move, rows: [{ id: "S-Y3", path: TICKETS, bytes: 1_800_000 }], sessionID: "SAVED" } as DiskRun;
  const kept = list.keptAfterRun(keptScan(), fromSaved, ended(), ENDED)!;
  assert.equal(kept.data.disk.sessionID, "SCAN");
  assert.ok(!kept.data.disk.sections.some((section) => section.items.some((one) => one.path === TICKETS)));
  // A run kept before runs said their session: what it spent is not known, so nothing is sent with this answer.
  const legacy = { ...move } as DiskRun & { sessionID?: string };
  delete legacy.sessionID;
  assert.equal(list.keptAfterRun(keptScan(), legacy, ended(), ENDED)?.data.disk.sessionID, "");
});

test("what is not known to be gone stays listed; an answer whose remaining rows are not known is let go", () => {
  // macOS refused the file: it is still there, and Mint's next session does not hold it (`fresh`).
  const refused = list.keptAfterRun(
    keptScan(),
    move,
    ended({ ...moved, cleanedCount: 0, failedCount: 1, failures: [{ path: TICKETS, reason: "macOS refused" }] }),
    ENDED,
  )!;
  assert.ok(refused.data.disk.sections.some((section) => section.items.some((one) => one.path === TICKETS)));
  assert.equal(refused.data.disk.sessionID, "");
  // Mint refused the request: nothing moved, and the session it claimed is spent.
  const notRun = list.keptAfterRun(keptScan(), move, { phase: "refused", message: "Scan again." }, ENDED)!;
  assert.equal(notRun.data.disk.sections.flatMap((section) => section.items).length, 6);
  assert.equal(notRun.data.disk.sessionID, "");
  // The week held all of it back: nothing moved.
  const heldAll = list.keptAfterRun(keptScan(), move, ended({ ...moved, cleanedCount: 0, blockedCount: 1 }), ENDED)!;
  assert.equal(heldAll.data.disk.sections.flatMap((section) => section.items).length, 6);
  // The week held part of it, and Mint does not say which part went; or the run ended without an answer.
  const twoRows = {
    ...move,
    rows: [...move.rows, { id: "Y2", path: "/Users/y/Downloads/Ubuntu.iso", bytes: 5.8 * GB }],
  };
  assert.equal(list.keptAfterRun(keptScan(), twoRows, ended({ ...moved, blockedCount: 1 }), ENDED), undefined);
  assert.equal(list.keptAfterRun(keptScan(), move, { phase: "lost" }, ENDED), undefined);
});

test("an opening after a move that ended with no view open lists what is left; one while it runs lists none of it, as before", () => {
  const now = at(28, 20);
  // The view closed during the move: its answer was written to the run's file, and no view took it out yet.
  const opened = list.keptOnOpen(keptScan(), undefined, { run: move, phase: ended() }, now)!;
  assert.equal(opened.data.disk.sessionID, "NEXT");
  assert.ok(!opened.data.disk.sections.some((section) => section.items.some((one) => one.path === TICKETS)));
  assert.equal(list.keptOnOpen(keptScan(), undefined, { run: move, phase: { phase: "running" } }, now), undefined);
});

test("a broken or older kept entry is let go, never read into a throw at a clean's end or an opening", () => {
  const broken = { at: SCANNED, data: { copies } } as unknown as Parameters<typeof list.keptAfterRun>[0];
  assert.equal(list.keptAfterRun(broken, move, ended(), ENDED), undefined);
  assert.equal(list.keptOnOpen(broken, undefined, undefined, at(21)), undefined);
  const noSession = { at: SCANNED, data: { disk: { sections: [] } } } as unknown as Parameters<
    typeof list.keptOnOpen
  >[0];
  assert.equal(list.keptOnOpen(noSession, undefined, undefined, at(21)), undefined);
});

// Mac Status --------------------------------------------------------------------------------------------------------

test('W3-DA: Mac Status reads the answer the move left, never "Nothing to free right now" while it lists items', () => {
  const now = at(25, 30);
  const kept = list.keptOnOpen(afterMove(), ENDED, undefined, now);
  const figures = list.freeDiskFigures(kept, true);
  // Optimizable as Free Disk lists it (`keptCopies`, round 9): the kept answer's copies.
  const optimizable = list.keptOptimizable(list.keptCopies({ kept, now }), true);
  assert.equal(figures?.safeToCleanBytes, 18.5 * GB);
  assert.equal(optimizable, 4.5 * GB);
  const total = saved.diskTotal({ looked: optimizable, safeToClean: figures?.safeToCleanBytes });
  assert.equal(total.getBack, 23 * GB);
  const line = saved.statusSearchLine({ getBack: total.getBack, answered: true, menuBar: MENU_BAR, onFor: [], now });
  assert.equal(line, "23.0 GB can come back · Auto Care off");
  // A Scan of Safe to clean and Yours alone keeps no copies: Optimizable is not known, Safe to clean still counts.
  const diskOnly = list.keptAfterRun(
    answerToKeep({ at: SCANNED, disk: scan, partitioned: true, diskSession: "SCAN", copiesSpent: false })!,
    move,
    ended(),
    ENDED,
  );
  const keptDisk = list.keptOnOpen(diskOnly, ENDED, undefined, now);
  const alone = list.freeDiskFigures(keptDisk, true);
  const partial = saved.diskTotal({
    looked: list.keptOptimizable(list.keptCopies({ kept: keptDisk, now }), true),
    safeToClean: alone?.safeToCleanBytes,
  });
  assert.equal(partial.optimizableUnknown, true);
  assert.doesNotMatch(
    saved.statusSearchLine({ getBack: partial.getBack, answered: true, menuBar: MENU_BAR, onFor: [], now }),
    /Nothing to free/,
  );
  // Past the hour Mac Status keeps nothing of it either: Mint's own figure, as the menu bar says it.
  const late = at(20) + 61 * 60_000;
  assert.equal(list.freeDiskFigures(list.keptOnOpen(afterMove(), ENDED, undefined, late), true), undefined);
  assert.equal(
    saved.statusSearchLine({ getBack: undefined, answered: true, menuBar: MENU_BAR, onFor: [], now: late }),
    "Nothing to free right now · last Scan 1 h ago",
  );
});

// The views' wiring of the above ------------------------------------------------------------------------------------

const scanView = readFileSync(join(import.meta.dirname, "..", "src", "mint-scan.tsx"), "utf8");
const statusView = readFileSync(join(import.meta.dirname, "..", "src", "mint-status.tsx"), "utf8");
const store = readFileSync(join(import.meta.dirname, "..", "src", "recent-store.ts"), "utf8");
const steps = readFileSync(join(import.meta.dirname, "..", "src", "free-disk-steps.ts"), "utf8");

test("the views wire it: a clean no longer forgets the answer it acts on, its end takes out what went, both commands read it so", () => {
  assert.doesNotMatch(scanView, /forgetDiskAnswers\(\)/);
  assert.match(scanView, /sessionID: held\.sessionID,\s*\n\s*answerFile: runAnswerFile\(token\),/);
  // A clean's own settle lives in Free Disk's clean step since round 13 (`free-disk-steps.ts`), which Free Disk and Get
  // Back Space both call; once only, so a second settle never reads the removed file as a lost answer.
  assert.match(scanView, /sendClean\(\s*cli,\s*record,/);
  assert.match(
    steps,
    /settleOnce\(record, \(\) => phase \?\? runPhase\(record, Date\.now\(\), readText, processRuns\)\)/,
  );
  assert.match(steps, /if \(readDiskRun\(\)\?\.token !== run\.token\) return;\s*settleDiskRun\(run, phase\(\)\);/);
  assert.match(scanView, /if \(readDiskRun\(\)\?\.token === restored\.token\) settleDiskRun\(restored, phase\);/);
  assert.match(
    scanView,
    /keptOnOpen\(readRecent<FreeDiskAnswer>\(keptKey\), lastRunEnded\(\), restoredPhase, Date\.now\(\)\)/,
  );
  assert.match(scanView, /const keptHow = keptUse\(/);
  assert.match(scanView, /listedTime = shownScanAt\(/);
  assert.match(store, /keptAfterRun\(keptSince\(readRecent<.*>\(key\), lastRunEnded\(\)\), run, phase, endedAt\)/);
  assert.match(statusView, /keptOnOpen\(\s*readRecent</);
  assert.match(statusView, /diskTotal\(/);
  assert.match(statusView, /statusSearchLine\(/);
});
