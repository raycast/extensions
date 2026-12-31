// Codex review 12-03 of round 4, R4-1: a row that moved came back after a group Scan that failed. Open a kept answer,
// clean one row and stay in Free Disk (`strike.gone` hides it); past Mint's 14 minutes ↵ on a group starts its Scan;
// `lookAgain` cleared the strike marks and kept the answer; the Scan stopped, and the row was listed again (it could
// not be cleaned again: the kept answer is only shown then, and Mint refuses an id outside its session).
//
// What must hold: a row that moved never shows again in that opening, whatever happens to a later Scan. Each step runs
// the view's own expressions (`free-disk-view.mts`); React's state is the scope.
import assert from "node:assert/strict";
import test from "node:test";
import * as list from "../src/free-disk-list.ts";
import { bucketsOf } from "../src/mint-panes.ts";
import { answerToKeep, canActOn, looksAgain, scanTimeOf } from "../src/recent-answer.ts";
import { cleanOutcome } from "../src/disk-run.ts";
import {
  FREE_DISK_BODY,
  FREE_DISK_RENDER,
  TICKETS,
  copies,
  moveRun,
  moved,
  present,
  raycastScan,
  render,
  scanView,
  titlesOf,
  useMemo,
  viewFunction,
} from "./free-disk-view.mts";

/** The strike as `useStrike` keeps it: `reset` starts over with nothing struck or folded away. */
function strikeOf(gone: string[]) {
  const strike = {
    struck: new Set(gone),
    gone: new Set(gone),
    active: false,
    reset() {
      strike.struck = new Set();
      strike.gone = new Set();
    },
  };
  return strike;
}

test("R4-1: a row that moved stays gone while a group Scan runs and after it stops, past Mint's 14 minutes", () => {
  // The Raycast Scan answered 15 min ago and was kept; Free Disk opened on it 2 min after, while Mint held its session.
  const now = Date.now();
  const scanned = now - 15 * 60_000;
  const keptAnswer = answerToKeep({
    at: scanned,
    disk: raycastScan,
    copies,
    present,
    partitioned: true,
    diskSession: "SCAN",
    copiesSpent: false,
  })!;
  const opened = list.keptOnOpen(keptAnswer, undefined, undefined, scanned + 2 * 60_000);
  assert.ok(opened);
  const openedActs = Boolean(opened && canActOn(opened, scanned + 2 * 60_000) && opened.data.disk.sessionID);
  assert.equal(openedActs, true);
  // "Concert tickets.pdf" went to the Trash with the kept answer's session; Mint left NEXT for the other rows.
  const run = moveRun(scanned + 3 * 60_000, "/tmp/answer-MOVE.json");
  const outcome = cleanOutcome(run.rows, moved, false);
  assert.deepEqual(outcome.done, ["Y3"]);
  let sessions = [
    { kind: "kept", sessionID: "SCAN" },
    { kind: "sent", source: "kept" },
    { kind: "cleaned", source: "kept", next: moved.nextSessionID, fresh: outcome.fresh },
  ].reduce((state, event) => list.nextSessions(state, event as list.DiskSessionEvent), list.NO_SESSIONS);
  const strike = strikeOf(outcome.done);
  const kept = { current: opened };
  let look = { disk: false, copies: false };
  let receipts: Record<string, unknown> = { yours: { bytes: 1_800_000, text: "moved to the Trash" } };

  const scope = (scan: { data?: unknown; isLoading: boolean; error?: Error }) => ({
    useMemo,
    keptUse: list.keptUse,
    keptGivesWay: list.keptGivesWay,
    lastRunEnded: () => undefined,
    listedSource: list.listedSource,
    sessionFor: list.sessionFor,
    sectionsOf: list.sectionsOf,
    bucketsOf,
    looksAgain,
    scanTimeOf,
    keptCopies: list.keptCopies,
    keptAlone: { current: undefined },
    saved: { data: undefined, isLoading: true, error: undefined },
    keptSaved: undefined,
    askSaved: !openedActs,
    scan,
    copies: { data: undefined, isLoading: false },
    present: { data: undefined },
    lastScan: { current: undefined },
    opened,
    openedActs,
    sessions,
    kept,
    menuBar: undefined,
    look,
    grouped: true,
    strike,
    receipts,
    ticks: new Map(),
  });
  const yours = (scan: { data?: unknown; isLoading: boolean; error?: Error }) =>
    render(scanView, FREE_DISK_BODY, FREE_DISK_RENDER, scope(scan));

  // Before: past 14 min the kept answer is shown, without the row that moved.
  const before = yours({ isLoading: false });
  assert.equal(before.source, "kept");
  assert.deepEqual(titlesOf(before.sections, "yours"), [
    "Windows11_InsiderPreview_ARM64.iso",
    "Ubuntu 24.04 desktop arm64.iso",
  ]);

  // ↵ "Scan Yours": the view's own `lookAgain` for one group.
  const lookAgain = viewFunction<(parts: { disk: boolean; copies: boolean }) => void>(
    scanView,
    "lookAgain",
    {
      updateSessions: (event: list.DiskSessionEvent) => {
        sessions = list.nextSessions(sessions, event);
      },
      setCopiesSpent: () => undefined,
      tokens: { current: { disk: "D0", copies: "C0" } },
      newProgressToken: () => "D1",
      lookStarts: { current: {} },
      kept,
      keptAlone: { current: undefined },
      strike,
      setReceipts: (next: Record<string, unknown>) => {
        receipts = next;
      },
      setLook: (update: (current: typeof look) => typeof look) => {
        look = update(look);
      },
    },
    FREE_DISK_BODY,
  );
  lookAgain({ disk: true, copies: false });

  // While that Scan runs, the last answer stays listed (review 12-03 C-F10), and the row that moved is not in it.
  const during = yours({ isLoading: true });
  assert.equal(during.source, "kept");
  assert.ok(
    !titlesOf(during.sections, "yours").includes("Concert tickets.pdf"),
    `while the Scan runs, Yours lists ${JSON.stringify(titlesOf(during.sections, "yours"))}`,
  );

  // The Scan stops: usePromise keeps no answer after an error, and the kept answer is listed again.
  const after = yours({ isLoading: false, error: new Error("This Scan stopped before it finished.") });
  assert.equal(after.source, "kept");
  assert.deepEqual(
    titlesOf(after.sections, "yours"),
    ["Windows11_InsiderPreview_ARM64.iso", "Ubuntu 24.04 desktop arm64.iso"],
    `after the Scan stopped, the row at ${TICKETS} that moved is listed again`,
  );
  // Nothing of it can be sent: the kept answer is shown past Mint's 14 minutes, and ↵ scans again.
  assert.equal(after.keptActs, false);
  assert.equal(after.diskSession, null);
});

test("R4-1: a row a clean took stays gone through ⌘R that stops, with this opening's own Scan listed", () => {
  // This opening's Scan answered; one row was cleaned with its session; then ⌘R, and the new Scan stopped.
  const now = Date.now();
  const strike = strikeOf(["Y3"]);
  let look = { disk: true, copies: true };
  const kept = { current: undefined as unknown };
  let sessions = [
    { kind: "scanStarted" },
    { kind: "scanAnswered", sessionID: "SCAN", seenAt: now - 5 * 60_000 },
    { kind: "sent", source: "scan" },
    { kind: "cleaned", source: "scan", next: "NEXT", fresh: false },
  ].reduce((state, event) => list.nextSessions(state, event as list.DiskSessionEvent), list.NO_SESSIONS);
  const lookAgain = viewFunction<(parts: { disk: boolean; copies: boolean }) => void>(
    scanView,
    "lookAgain",
    {
      updateSessions: (event: list.DiskSessionEvent) => {
        sessions = list.nextSessions(sessions, event);
      },
      setCopiesSpent: () => undefined,
      tokens: { current: { disk: "D0", copies: "C0" } },
      newProgressToken: () => "D1",
      lookStarts: { current: {} },
      kept,
      keptAlone: { current: undefined },
      strike,
      setReceipts: () => undefined,
      setLook: (update: (current: typeof look) => typeof look) => {
        look = update(look);
      },
    },
    FREE_DISK_BODY,
  );
  lookAgain({ disk: true, copies: true });
  const view = render(scanView, FREE_DISK_BODY, FREE_DISK_RENDER, {
    useMemo,
    keptUse: list.keptUse,
    keptGivesWay: list.keptGivesWay,
    lastRunEnded: () => undefined,
    listedSource: list.listedSource,
    sessionFor: list.sessionFor,
    sectionsOf: list.sectionsOf,
    bucketsOf,
    looksAgain,
    scanTimeOf,
    keptCopies: list.keptCopies,
    keptAlone: { current: undefined },
    saved: { data: undefined, isLoading: true, error: undefined },
    keptSaved: undefined,
    askSaved: false,
    scan: { data: undefined, isLoading: false, error: new Error("stopped") },
    copies: { data: undefined, isLoading: false, error: new Error("stopped") },
    present: { data: undefined },
    lastScan: { current: raycastScan },
    opened: undefined,
    openedActs: false,
    sessions,
    kept,
    menuBar: undefined,
    look,
    grouped: true,
    strike,
    receipts: {},
    ticks: new Map(),
  });
  assert.equal(view.source, "scan");
  assert.ok(!titlesOf(view.sections, "yours").includes("Concert tickets.pdf"));
  assert.equal(view.diskSession, "NEXT");
});
