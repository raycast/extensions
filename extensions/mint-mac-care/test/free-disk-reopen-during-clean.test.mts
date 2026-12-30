// Codex review 12-03 of round 4, R4-2: reopened while a clean runs, Free Disk stayed empty after the clean ended. Start
// a clean, close Free Disk, reopen it while the clean runs, on a Mac whose `disk.saved` is empty: `keptOnOpen` rightly
// holds the kept answer back during the run, but the view never read it again. `settleDiskRun` wrote what the clean
// left to the cache, and the rows came only after another close and reopen.
//
// What must hold: when the clean ends, the open view lists what is left, without a reopen. The view's own expressions
// run here (`free-disk-view.mts`), and `recent-store.ts` runs for real over an in-memory Raycast Cache
// (`raycast-api-stub.mjs`).
import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import * as list from "../src/free-disk-list.ts";
import { bucketsOf } from "../src/mint-panes.ts";
import { answerToKeep, canActOn, looksAgain, scanTimeOf } from "../src/recent-answer.ts";
import { cleanOutcome, type RunPhase } from "../src/disk-run.ts";
import {
  FREE_DISK_BODY,
  FREE_DISK_RENDER,
  copies,
  moveRun,
  moved,
  present,
  raycastScan,
  render,
  scanView,
  stateInitial,
  titlesOf,
  useMemo,
  viewFunction,
} from "./free-disk-view.mts";

register("./raycast-api-hook.mjs", import.meta.url);
const store = await import("../src/recent-store.ts");
const { Cache } = await import("./raycast-api-stub.mjs");

/** Free Disk's key on a Mint with both halves of Optimizable (1.1.3 and later). */
const KEPT_KEY = "free-disk:2";
/** `disk.saved` on the walk's Mac: Mint has no last Scan of its own. */
const NO_SAVED = { available: false, itemCount: 0, totalBytes: 0, sections: [] };

/**
 * Free Disk reopened while an earlier opening's clean of "Concert tickets.pdf" runs; the clean then ends as `phase`
 * says. Returns the view as it renders before and after, with no reopen between.
 */
function reopenDuringClean(scannedMinutesAgo: number, phase: (run: ReturnType<typeof moveRun>) => RunPhase) {
  new Cache({ namespace: "mint-recent" }).clear();
  const now = Date.now();
  const scanned = now - scannedMinutesAgo * 60_000;
  store.keepRecent(
    KEPT_KEY,
    answerToKeep({
      at: scanned,
      disk: raycastScan,
      copies,
      present,
      partitioned: true,
      diskSession: "SCAN",
      copiesSpent: false,
    })!,
  );
  const run = moveRun(now - 60_000, store.runAnswerFile("MOVE"));
  store.keepDiskRun(run);

  // The reopening: the view's own first values, the clean still running.
  const opening = {
    keptOnOpen: list.keptOnOpen,
    readRecent: store.readRecent,
    lastRunEnded: store.lastRunEnded,
    keptKey: KEPT_KEY,
    restoredPhase: { run: store.readDiskRun(), phase: { phase: "running" } },
    canActOn,
    savedRows: true,
  };
  const opened = stateInitial<unknown>(scanView, "opened", opening, FREE_DISK_BODY);
  const openedActs = stateInitial<boolean>(scanView, "openedActs", { ...opening, opened }, FREE_DISK_BODY);
  const askSaved = stateInitial<boolean>(
    scanView,
    "askSaved",
    { savedRows: true, opened, openedActs, otherCommandsScan: list.otherCommandsScan },
    FREE_DISK_BODY,
  );
  const savedAnswer = { ...NO_SAVED, askedAt: now - 50_000 };
  const state = {
    opened,
    openedActs,
    sessions: list.nextSessions(list.NO_SESSIONS, { kind: "saved", sessionID: undefined, askedAt: now - 50_000 }),
  };
  const kept = { current: opened };
  const draw = () =>
    render(scanView, FREE_DISK_BODY, FREE_DISK_RENDER, {
      useMemo,
      keptUse: list.keptUse,
      keptGivesWay: list.keptGivesWay,
      lastRunEnded: store.lastRunEnded,
      listedSource: list.listedSource,
      sessionFor: list.sessionFor,
      sectionsOf: list.sectionsOf,
      bucketsOf,
      looksAgain,
      scanTimeOf,
      keptCopies: list.keptCopies,
      keptAlone: { current: undefined },
      saved: { data: savedAnswer, isLoading: false, error: undefined },
      keptSaved: undefined,
      askSaved,
      scan: { data: undefined, isLoading: false },
      copies: { data: undefined, isLoading: false },
      present: { data: undefined },
      lastScan: { current: undefined },
      opened: state.opened,
      openedActs: state.openedActs,
      sessions: state.sessions,
      kept,
      menuBar: undefined,
      look: { disk: false, copies: false },
      grouped: true,
      strike: { gone: new Set(["Y3"]), struck: new Set(["Y3"]) },
      receipts: {},
      ticks: new Map(),
    });
  const during = draw();

  // The clean ends while this opening watches it: the view's own `follow`.
  const follow = viewFunction<(phase: RunPhase, seenRunning: boolean) => void>(
    scanView,
    "follow",
    {
      shownRun: { current: undefined },
      restored: run,
      settleDiskRun: store.settleDiskRun,
      readDiskRun: store.readDiskRun,
      cleanOutcome,
      strike: { end: (_done: string[], settled?: () => void) => settled?.() },
      setRun: () => undefined,
      setReceipts: () => undefined,
      updateSessions: (event: list.DiskSessionEvent) => {
        state.sessions = list.nextSessions(state.sessions, event);
      },
      savedRows: true,
      askSavedAgain: { current: async () => savedAnswer },
      showToast: async () => undefined,
      Toast: { Style: { Failure: "failure" } },
      kept,
      setOpened: (value: unknown) => {
        state.opened = value;
      },
      setOpenedActs: (value: boolean) => {
        state.openedActs = value;
      },
      keptOnOpen: list.keptOnOpen,
      readRecent: store.readRecent,
      lastRunEnded: store.lastRunEnded,
      keptKey: KEPT_KEY,
      canActOn,
    },
    FREE_DISK_BODY,
  );
  follow(phase(run), true);
  return { during, after: draw(), askSaved };
}

const ended = (): RunPhase => ({ phase: "ended", answer: moved });

test("R4-2: reopened while a clean runs, Free Disk lists what the clean left once it ends, without a reopen", () => {
  const { during, after, askSaved } = reopenDuringClean(6, ended);
  // While the clean runs, nothing of the kept answer is listed (the rows going are not known yet), and Mint's last
  // Scan is asked: it has none.
  assert.equal(askSaved, true);
  assert.equal(during.source, undefined);
  assert.deepEqual(titlesOf(during.sections, "yours"), []);
  // The clean ends: the answer less what moved, at once, acted on with Mint's next session (6 min after its Scan).
  assert.equal(after.source, "kept", "after the clean, Free Disk lists nothing until it is reopened");
  assert.deepEqual(titlesOf(after.sections, "yours"), [
    "Windows11_InsiderPreview_ARM64.iso",
    "Ubuntu 24.04 desktop arm64.iso",
  ]);
  assert.deepEqual(titlesOf(after.sections, "safeToClean"), ["Xcode DerivedData", "npm cache"]);
  assert.deepEqual(titlesOf(after.sections, "optimizable"), ["clip.mov"]);
  assert.equal(after.keptActs, true);
  assert.equal(after.diskSession, "NEXT");
});

test("R4-2: a clean that ends past Mint's 14 minutes lists what it left, shown, and ↵ scans again", () => {
  const { after } = reopenDuringClean(20, ended);
  assert.equal(after.source, "kept");
  assert.deepEqual(titlesOf(after.sections, "yours"), [
    "Windows11_InsiderPreview_ARM64.iso",
    "Ubuntu 24.04 desktop arm64.iso",
  ]);
  assert.equal(after.keptActs, false);
  assert.equal(after.diskSession, null);
});

test("R4-2: a clean whose answer is lost leaves nothing listed, as before: what is left is not known", () => {
  const { after } = reopenDuringClean(6, () => ({ phase: "lost" }));
  assert.equal(after.source, undefined);
  assert.deepEqual(titlesOf(after.sections, "yours"), []);
  assert.equal(store.readRecent(KEPT_KEY), undefined);
});
