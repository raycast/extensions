// Which Disk answer Free Disk lists, the session ↵ sends for it, and what it keeps for the next opening (review 12-03
// C-F2, C-F9, C-F10, C-F19). Mint's sessions are single-use and last 15 minutes: a clean spends the one it names and
// answers with the next for the rows it did not name. Each test calls what the command decides.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  NO_SESSIONS,
  cleanPlan,
  listedSource,
  nextSessions,
  sectionsOf,
  sessionFor,
  type DiskSessionEvent,
  type DiskSessions,
} from "../src/free-disk-list.ts";
import { cleanOutcome, runLatch, type DiskClean } from "../src/disk-run.ts";
import { paneActions } from "../src/free-disk-panes.ts";
import { bucketsOf, type DiskScan } from "../src/mint-panes.ts";
import { ACTIONABLE_MS, answerToKeep, copiesActionable, stillSays } from "../src/recent-answer.ts";

const play = (events: DiskSessionEvent[], from: DiskSessions = NO_SESSIONS) => events.reduce(nextSessions, from);
const listed = (
  sessions: DiskSessions,
  has: { scan?: boolean; saved?: boolean; savedLive?: boolean; kept?: boolean },
) =>
  listedSource({
    scan: Boolean(has.scan),
    saved: Boolean(has.saved),
    savedLive: has.savedLive ?? Boolean(has.saved),
    kept: Boolean(has.kept),
    sessions,
  });

// C-F10 ------------------------------------------------------------------------------------------------------------

test("after a Scan that stopped, Mint's last Scan stays listed and ↵ still has its session", () => {
  // Mint's last Scan answered, then ⌘R, and the Scan stops: usePromise drops its answer, the saved rows stay listed.
  const sessions = play([{ kind: "saved", sessionID: "SAVED", askedAt: 1_000 }, { kind: "scanStarted" }]);
  const source = listed(sessions, { saved: true });
  assert.equal(source, "saved");
  assert.equal(sessionFor(source, sessions), "SAVED");
});

test("after a second Scan that stopped, the first Scan's rows stay listed with its session; without them, Mint's last Scan's", () => {
  const sessions = play([
    { kind: "saved", sessionID: "SAVED", askedAt: 1_000 },
    { kind: "scanStarted" },
    { kind: "scanAnswered", sessionID: "SCAN-1", seenAt: 2_000 },
    { kind: "scanStarted" },
  ]);
  // The second Scan stops: Free Disk still holds the first one's answer (`lastScan`), and lists it.
  const source = listed(sessions, { scan: true, saved: true });
  assert.equal(source, "scan");
  assert.equal(sessionFor(source, sessions), "SCAN-1");
  // No Scan answer in hand: Mint's last Scan, with its own session, never the Scan's.
  const without = listed(sessions, { saved: true });
  assert.equal(without, "saved");
  assert.equal(sessionFor(without, sessions), "SAVED");
});

test("an answer of Mint's last Scan asked before this opening's Scan answered never replaces that Scan", () => {
  const sessions = play([
    { kind: "scanStarted" },
    { kind: "scanAnswered", sessionID: "SCAN", seenAt: 5_000 },
    { kind: "saved", sessionID: "LATE", askedAt: 1_000 },
  ]);
  const source = listed(sessions, { scan: true, saved: true });
  assert.equal(source, "scan");
  assert.equal(sessionFor(source, sessions), "SCAN");
});

// C-F9 -------------------------------------------------------------------------------------------------------------

const rows = Array.from({ length: 10 }, (_, index) => ({ id: `R${index}`, path: `/Users/y/r${index}`, bytes: 1e9 }));
const answer = (over: Partial<DiskClean>): DiskClean => ({
  cleanedCount: 10,
  failedCount: 0,
  movedToTrashBytes: 0,
  permanentlyDeletedBytes: 10e9,
  physicallyReclaimedBytes: 10e9,
  blockedCount: 0,
  failures: [],
  nextSessionID: "NEXT",
  ...over,
});

test("when the week's allowance holds part of a clean, the plan page is given what Mint held, and ↵ needs a fresh answer", () => {
  const outcome = cleanOutcome(
    rows,
    answer({ cleanedCount: 7, blockedCount: 3, blockedBytes: 3e9, permanentlyDeletedBytes: 7e9 }),
    true,
  );
  assert.equal(outcome.held, true);
  assert.equal(outcome.heldBytes, 3e9);
  // Mint's next session holds only the rows not chosen: the three it held are not in it.
  assert.equal(outcome.fresh, true);
  const sessions = play([
    { kind: "scanAnswered", sessionID: "SCAN", seenAt: 5_000 },
    { kind: "sent", source: "scan" },
    { kind: "cleaned", source: "scan", next: "NEXT", fresh: outcome.fresh },
  ]);
  assert.equal(sessionFor("scan", sessions), null);
  // Mint's last Scan, asked again after the clean, is listed with its own session.
  const refreshed = nextSessions(sessions, { kind: "saved", sessionID: "FRESH", askedAt: 9_000 });
  const source = listed(refreshed, { scan: true, saved: true });
  assert.equal(source, "saved");
  assert.equal(sessionFor(source, refreshed), "FRESH");
});

test("a clean that left a chosen row behind (macOS refused it, or Mint did not name it) needs a fresh answer too", () => {
  const named = cleanOutcome(
    rows,
    answer({ cleanedCount: 9, failedCount: 1, failures: [{ path: "/Users/y/r3", reason: "In use" }] }),
    true,
  );
  assert.deepEqual([named.done.length, named.fresh, named.heldBytes], [9, true, undefined]);
  const unnamed = cleanOutcome(rows, answer({ cleanedCount: 8, failedCount: 2, failures: [] }), true);
  assert.deepEqual([unnamed.done.length, unnamed.fresh], [0, true]);
});

test("a clean that removed every chosen row hands the other rows to Mint's next session", () => {
  const outcome = cleanOutcome(rows, answer({}), true);
  assert.deepEqual([outcome.done.length, outcome.fresh, outcome.held], [10, false, false]);
  const sessions = play([
    { kind: "scanAnswered", sessionID: "SCAN", seenAt: 5_000 },
    { kind: "sent", source: "scan" },
  ]);
  // While the clean runs, its session is spent: nothing else is sent with it.
  assert.equal(sessionFor("scan", sessions), null);
  const after = nextSessions(sessions, { kind: "cleaned", source: "scan", next: "NEXT", fresh: false });
  assert.equal(sessionFor("scan", after), "NEXT");
  // No row left to review: Mint answers no next session.
  assert.equal(
    sessionFor("scan", nextSessions(sessions, { kind: "cleaned", source: "scan", next: null, fresh: false })),
    null,
  );
});

test("a clean an earlier opening ran spends every session this opening holds", () => {
  const sessions = play([
    { kind: "kept", sessionID: "KEPT" },
    { kind: "saved", sessionID: "SAVED", askedAt: 1_000 },
    { kind: "pruned" },
  ]);
  assert.deepEqual(
    [sessionFor("kept", sessions), sessionFor("saved", sessions), sessionFor("scan", sessions)],
    [null, null, null],
  );
});

// C-F2 -------------------------------------------------------------------------------------------------------------

const disk = { sessionID: "SCAN", sections: [] };
const copies = { sessionID: "COPIES", items: [] };

test("a Scan whose session a clean spent is never kept for the next opening, whatever changes after", () => {
  // ↵ cleaned Safe to clean, then ↵ on Optimizable changed the copies: the pre-clean Scan must not be written back.
  for (const diskSession of [null, "NEXT"]) {
    assert.equal(
      answerToKeep({ at: 1_000, disk, copies, present: {}, partitioned: true, diskSession, copiesSpent: true }),
      undefined,
    );
  }
});

test("an answer older than the last clean's end is never kept, and never listed by the next opening", () => {
  assert.equal(
    answerToKeep({ at: 1_000, disk, partitioned: true, diskSession: "SCAN", copiesSpent: false, runEnded: 2_000 }),
    undefined,
  );
  assert.equal(stillSays({ at: 1_000, data: {} }, 2_000), undefined);
  assert.deepEqual(stillSays({ at: 3_000, data: {} }, 2_000), { at: 3_000, data: {} });
  assert.deepEqual(stillSays({ at: 3_000, data: {} }, undefined), { at: 3_000, data: {} });
});

test("a Scan Mint still holds is kept; its copies once partitioned and while Mint holds them", () => {
  assert.deepEqual(
    answerToKeep({
      at: 3_000,
      disk,
      copies,
      present: { p: 1 },
      partitioned: true,
      diskSession: "SCAN",
      copiesSpent: false,
      runEnded: 2_000,
    }),
    { at: 3_000, data: { disk, copies, present: { p: 1 } } },
  );
  assert.deepEqual(
    answerToKeep({
      at: 3_000,
      disk,
      copies,
      present: { p: 1 },
      partitioned: false,
      diskSession: "SCAN",
      copiesSpent: false,
    }),
    { at: 3_000, data: { disk, copies: undefined, present: undefined } },
  );
  // An Optimize spent the copies: the Scan is kept without them.
  assert.deepEqual(
    answerToKeep({
      at: 3_000,
      disk,
      copies,
      present: { p: 1 },
      partitioned: true,
      diskSession: "SCAN",
      copiesSpent: true,
    }),
    { at: 3_000, data: { disk, copies: undefined, present: undefined } },
  );
});

// C-F19 ------------------------------------------------------------------------------------------------------------

test("Optimizable's copies age within one opening: after Mint's 15 minutes ↵ looks again instead of being refused", () => {
  const now = 100 * 60_000;
  assert.equal(copiesActionable({ answeredAt: now - 60_000 }, now), true);
  assert.equal(copiesActionable({ answeredAt: now - ACTIONABLE_MS }, now), false);
  assert.equal(copiesActionable({ answeredAt: now - 15 * 60_000 }, now), false);
  assert.equal(copiesActionable({ keptAt: now - 60_000 }, now), true);
  assert.equal(copiesActionable({ keptAt: now - 20 * 60_000 }, now), false);
  assert.equal(copiesActionable({}, now), false);
});

// The view's wiring of the above -------------------------------------------------------------------------------------

const view = readFileSync(join(import.meta.dirname, "..", "src", "mint-scan.tsx"), "utf8");

test("rows listed with no session Mint holds offer nothing to free: ↵ scans their bucket again", () => {
  const scan: DiskScan = {
    sessionID: "S",
    sections: [
      {
        id: "d",
        title: "D",
        items: [
          {
            id: "A",
            label: "cache",
            path: "/Users/y/.cache/a",
            sizeBytes: 1e9,
            defaultSelected: true,
            tier: "recommended",
            group: "rebuildable",
          } as DiskScan["sections"][number]["items"][number],
        ],
      },
    ],
  };
  const sections = sectionsOf(
    bucketsOf(scan, undefined, true, undefined, true).map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: true,
      receipt: false,
    })),
    "all",
    new Map(),
  );
  const safe = sections.find((section) => section.key === "safeToClean")!;
  // No session: the bucket's part is held (`needsLook`), so ↵ is "Scan Safe to Clean", and the rows can still be chosen.
  const held = cleanPlan([safe], () => true)[0];
  assert.equal(held, undefined);
  const actions = paneActions("safeToClean", {
    section: safe,
    part: held,
    busy: false,
    lookOn: false,
    ownLook: false,
    needsLook: true,
  });
  assert.deepEqual(
    actions.slice(0, 3).map((action) => action.title),
    ["Scan Safe to Clean", "Open Mint", "Choose Items…"],
  );
  assert.ok(!actions.some((action) => action.kind === "free"));
  // The view holds a Disk bucket's part, and asks it to scan, whenever its rows have no session (`diskReady`).
  assert.match(view, /: !disk \|\| !diskReady;/);
  assert.match(view, /\(key\) => looking\(key\) \|\| needsLook\(key\),/);
  // Keep too (Mint 1.2.8): a row it says can go is sent with the listed answer's session, like Yours'.
  assert.match(view, /needsLook: needsLook\(key\),/);
});

test("one ↵ at a time: a second ↵ while the first is being set up is let go; the next one after it settles goes", () => {
  const latch = runLatch();
  assert.equal(latch.enter(), true);
  assert.equal(latch.enter(), false);
  latch.leave();
  assert.equal(latch.enter(), true);
  // Free Disk takes it before its first wait and lets it go when the ↵ settles, however it ends.
  assert.match(
    view,
    /if \(!parts\.length \|\| run \|\| strike\.active \|\| !freeing\.current\.enter\(\)\) return;\s*try \{/,
  );
  assert.match(view, /\} finally \{\s*freeing\.current\.leave\(\);\s*\}/);
});

test("the view keeps sessions per answer, spends one as a clean is sent, and asks Mint's last Scan again after a hold", () => {
  assert.match(view, /updateSessions\(\{ kind: "sent", source: held\.source \}\);/);
  assert.match(
    view,
    /updateSessions\(\{\s*kind: "cleaned",\s*source: held\.source,\s*next: result\.nextSessionID,\s*fresh: outcome\.fresh,?\s*\}\);/,
  );
  assert.match(view, /if \(outcome\.fresh && savedRows\) void askSavedAgain\.current\(\)/);
  assert.match(view, /wall\.held\(heldBytes\);/);
  assert.doesNotMatch(view, /wall\.held\(bytes\)/);
  // The next opening reads the kept answer only from after the last clean's end, or as a clean left it (`keptSince`
  // inside `keptOnOpen`; VM walk 3 12-03 W3-DA).
  assert.match(
    view,
    /keptOnOpen\(readRecent<FreeDiskAnswer>\(keptKey\), lastRunEnded\(\), restoredPhase, Date\.now\(\)\)/,
  );
  assert.match(view, /diskSession: sessionsRef\.current\.scan,/);
});
