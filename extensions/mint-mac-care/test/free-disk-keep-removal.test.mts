// Removal from Keep in Free Disk (Yukun, 2026-12-03: "除了 Keep 里面系统原生的这些程序，第三方这些我们都允许删"). Mint 1.2.8
// answers Free Disk's `disk.saved` and `disk.scan` with Keep as its Disk page lists it (`keep.rows`), each row with the
// page's verdict (`keepRemoval`); a third-party row it says can go is ticked by the person, never at the start, and goes
// to the Trash only. A Mint before 1.2.8 sends no `keep` and no `keepRemoval`: Keep stays read-only, as before. Each
// test calls what the command decides, against both answers.
import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanPlan,
  planQuestion,
  sectionsOf,
  tickAll,
  toggleTick,
  type GroupInput,
  keptAfterRun,
  type Ticks,
} from "../src/free-disk-list.ts";
import { parseDiskRun, type DiskRun } from "../src/disk-run.ts";
import { freeableBytes, headCaption, leftRow, marksOf, paneActions } from "../src/free-disk-panes.ts";
import { bucketsOf, type DiskItem, type DiskScan } from "../src/mint-panes.ts";

const GB = 1_000_000_000;
const HOME = "/Users/y";
const CONTAINER = `${HOME}/Library/Containers/com.example.notes`;
const WORKTREE = `${HOME}/github/app-wt`;
const DOTFILE = `${HOME}/.examplerc`;
const SESSION = "/private/tmp/claude-501/app/session-1";
const MAIL = `${HOME}/Library/Containers/com.apple.mail`;
const HELD = `${HOME}/Library/Application Support/Helper`;

/** A Keep row as Mint 1.2.8 lists it (`RaycastKeepRemoval.listing`). */
function keepRow(
  id: string,
  label: string,
  path: string,
  size: number,
  removal: {
    removable: boolean;
    held?: boolean;
    reason?: string;
    kind: string;
    bytes?: number;
    goes?: [string, number];
  },
): DiskItem {
  const reason = removal.removable ? null : (removal.reason ?? "macOS or developer tools need this");
  return {
    id,
    label,
    path,
    sizeBytes: size,
    defaultSelected: false,
    tier: "needs-review",
    group: "retained",
    chip: removal.removable || removal.held ? "Third-party" : "macOS",
    blockedReason: reason,
    keepRemoval: {
      removable: removal.removable,
      held: removal.held ?? false,
      reason,
      kind: removal.kind,
      bytes: removal.bytes ?? size,
      consequence: removal.goes?.[0] ?? null,
      consequenceOrder: removal.goes?.[1] ?? null,
    },
  };
}

const STARTS_FRESH = "Its app starts fresh and asks you to sign in again.";
const HISTORY = "A repository's history and any work not pushed go with it.";
const SETTINGS = "Settings stored there go back to their defaults until you put it back.";

/** Today's answer of a Mint before 1.2.8: Safe to clean, Yours, and a Scan row the page keeps (no `keep`). */
const before: DiskScan = {
  sessionID: "S-127",
  sections: [
    {
      id: "d",
      title: "Developer junk",
      items: [
        {
          id: "A",
          label: "cache",
          path: `${HOME}/.cache/a`,
          sizeBytes: 2 * GB,
          defaultSelected: true,
          tier: "recommended",
          group: "rebuildable",
          chip: "Caches",
        },
        {
          id: "B",
          label: "old.zip",
          path: `${HOME}/Downloads/old.zip`,
          sizeBytes: 1 * GB,
          defaultSelected: false,
          tier: "needs-review",
          group: "clutter",
          chip: "Downloads",
        },
        {
          id: "W",
          label: "worktree app-wt",
          path: WORKTREE,
          sizeBytes: 3 * GB,
          defaultSelected: false,
          tier: "needs-review",
          group: "retained",
          chip: "In use",
        },
      ],
    },
  ],
};

/** Mint 1.2.8's answer to Free Disk: the same rows, and Keep as the Disk page lists it. */
const now: DiskScan = {
  ...before,
  sessionID: "S-128",
  keep: {
    rows: [
      keepRow("W", "worktree app-wt", WORKTREE, 3 * GB, {
        removable: true,
        kind: "git_repository",
        goes: [HISTORY, 0],
      }),
      keepRow("K1", "com.example.notes", CONTAINER, 4 * GB, {
        removable: true,
        kind: "container",
        bytes: 5 * GB,
        goes: [STARTS_FRESH, 3],
      }),
      keepRow("K2", ".examplerc", DOTFILE, 0.1 * GB, { removable: true, kind: "dotfile", goes: [SETTINGS, 4] }),
      keepRow("K3", "session-1", SESSION, 0.5 * GB, { removable: true, kind: "session_temp" }),
      keepRow("K4", "com.apple.mail", MAIL, 6 * GB, { removable: false, kind: "macos" }),
      keepRow("K5", "Helper", HELD, 0.2 * GB, {
        removable: false,
        held: true,
        reason: "Quit Helper first",
        kind: "app_support",
      }),
    ],
    omittedCount: 0,
    omittedBytes: 0,
  },
};

const groupsOf = (scan: DiskScan): GroupInput[] =>
  bucketsOf(scan, undefined, true, undefined, true).map((bucket) => ({
    bucket,
    gone: new Set<string>(),
    reading: false,
    scanning: false,
    answered: bucket.key !== "optimizable",
    receipt: false,
  }));
const keepOf = (scan: DiskScan, ticks: Ticks = new Map()) =>
  sectionsOf(groupsOf(scan), "all", ticks).find((section) => section.key === "keep")!;
const pathOf = (scan: DiskScan, path: string) => keepOf(scan).rows.find((row) => row.entry.path === path)!.entry;
const actionKinds = (section: ReturnType<typeof keepOf>, part = cleanPlan([section])[0]) =>
  paneActions("keep", { section, part, busy: false, lookOn: false, ownLook: false, needsLook: false }).map(
    (action) => action.kind,
  );

test("Keep lists the Disk page's Keep: its rows once each, largest first, a Scan row the page keeps among them", () => {
  const keep = keepOf(now);
  assert.deepEqual(
    keep.rows.map((row) => row.entry.path),
    [MAIL, CONTAINER, WORKTREE, SESSION, HELD, DOTFILE],
  );
  // The chip the page's filter gives each row.
  assert.deepEqual(
    keep.rows.map((row) => row.entry.detail),
    ["macOS", "Third-party", "Third-party", "Third-party", "Third-party", "Third-party"],
  );
  // Yours and Safe to clean are as before, and what can be freed leaves Keep out: the Disk total is Optimizable + Safe
  // to clean, so Yours' 1 GB is out of it too (V-T1, Yukun 2026-12-03).
  const sections = sectionsOf(groupsOf(now), "all", new Map());
  assert.equal(freeableBytes(sections), freeableBytes(sectionsOf(groupsOf(before), "all", new Map())));
  assert.equal(freeableBytes(sections), 2 * GB);
});

test("a row Mint says can go is ticked by the person only; a macOS or held row never is", () => {
  const keep = keepOf(now);
  assert.ok(
    keep.rows.every((row) => !row.ticked),
    "nothing in Keep starts ticked",
  );
  const container = pathOf(now, CONTAINER);
  const mail = pathOf(now, MAIL);
  const held = pathOf(now, HELD);
  let ticks = toggleTick("keep", container, new Map());
  ticks = toggleTick("keep", mail, ticks);
  ticks = toggleTick("keep", held, ticks);
  assert.deepEqual(
    keepOf(now, ticks)
      .rows.filter((row) => row.ticked)
      .map((row) => row.entry.path),
    [CONTAINER],
  );
  // Choose All takes the rows that can go, never a locked or held one.
  const all = tickAll(
    "keep",
    keep.rows.map((row) => row.entry),
    true,
    new Map(),
  );
  assert.deepEqual(
    keepOf(now, all)
      .rows.filter((row) => row.ticked)
      .map((row) => row.entry.path),
    [CONTAINER, WORKTREE, SESSION, DOTFILE],
  );
  // Each row's mark: its box, ticked or not, or Keep's lock.
  assert.deepEqual(marksOf(keepOf(now, ticks), new Set()), ["lock", "on", "off", "off", "lock", "off"]);
});

test("↵ in Keep moves the chosen rows to the Trash, one request, never Delete Permanently", () => {
  const ticks = tickAll(
    "keep",
    keepOf(now).rows.map((row) => row.entry),
    true,
    new Map(),
  );
  const keep = keepOf(now, ticks);
  const [part] = cleanPlan([keep]);
  assert.equal(part.key, "keep");
  assert.equal(part.how, "trash");
  assert.deepEqual(
    part.entries.map((entry) => entry.id),
    ["K1", "W", "K3", "K2"],
  );
  assert.deepEqual(actionKinds(keep), ["free", "openMint", "choose", "tickAll", "rescan"]);
  assert.ok(!actionKinds(keep).includes("deletePermanently"));
  // Nothing chosen: ↵ opens Choose Items….
  assert.deepEqual(actionKinds(keepOf(now)), ["choose", "openMint", "tickAll", "rescan"]);
  // A tick kept for a row Mint no longer says can go (a new answer locks it) frees nothing.
  const locked: DiskScan = {
    ...now,
    keep: {
      ...now.keep!,
      rows: now.keep!.rows.map((row) => ({ ...row, keepRemoval: { ...row.keepRemoval!, removable: false } })),
    },
  };
  assert.deepEqual(cleanPlan([keepOf(locked, ticks)]), []);
  // The left row and the pane's line count what is chosen out of what can go.
  assert.equal(leftRow(keep).tag?.text, "4");
  assert.equal(headCaption(keep), "13.8 GB · 4 of 4 chosen");
});

test("with a Mint before 1.2.8 Keep stays read-only, exactly as today", () => {
  const keep = keepOf(before);
  assert.deepEqual(
    keep.rows.map((row) => row.entry.id),
    ["W"],
  );
  const ticks = tickAll(
    "keep",
    keep.rows.map((row) => row.entry),
    true,
    toggleTick("keep", keep.rows[0].entry, new Map()),
  );
  assert.ok(keepOf(before, ticks).rows.every((row) => !row.ticked));
  assert.deepEqual(
    cleanPlan(sectionsOf(groupsOf(before), "all", ticks)).map((part) => part.key),
    ["safeToClean"],
  );
  assert.deepEqual(marksOf(keep, new Set()), ["lock"]);
  assert.deepEqual(actionKinds(keep), ["openMint", "showItems", "rescan"]);
  assert.equal(headCaption(keep), "3.0 GB · 1 stay as they are");
});

test("Keep's question says what goes with the chosen rows in Mint's words, and moves them to the Trash", () => {
  const ticks = tickAll(
    "keep",
    keepOf(now).rows.map((row) => row.entry),
    true,
    new Map(),
  );
  const [part] = cleanPlan([keepOf(now, ticks)]);
  // The Disk page's dialog (`KeepRemovalConfirmation`): the whole size of what goes, its sentence, then each line of
  // what goes with the chosen rows once, in the page's order; the button moves to the Trash and is not destructive.
  const keeps =
    "The space comes back when you empty the Trash, and until then you can put them back. " +
    "Mint usually keeps these because your apps use them.";
  assert.deepEqual(planQuestion([part]), {
    title: "Move 4 kept items to the Trash (8.6 GB)?",
    message: `${keeps} ${HISTORY} ${STARTS_FRESH} ${SETTINGS}`,
    confirm: "Move to Trash",
    destructive: false,
  });
  const one = cleanPlan([keepOf(now, toggleTick("keep", pathOf(now, CONTAINER), new Map()))]);
  assert.deepEqual(planQuestion(one), {
    title: "Move 1 kept item to the Trash (5.0 GB)?",
    message: `${keeps} ${STARTS_FRESH}`,
    confirm: "Move to Trash",
    destructive: false,
  });
  const quiet = cleanPlan([keepOf(now, toggleTick("keep", pathOf(now, SESSION), new Map()))]);
  assert.equal(planQuestion(quiet)?.message, keeps);
  // Safe to clean keeps its 11-20 question and Delete Permanently; Yours' Move to Trash asks nothing, as before.
  const sections = sectionsOf(groupsOf(now), "all", new Map());
  const [safe] = cleanPlan(sections);
  assert.equal(safe.key, "safeToClean");
  assert.deepEqual([planQuestion([safe])?.confirm, planQuestion([safe])?.destructive], ["Delete Permanently", true]);
  // Both in one step: the delete's question, and still what goes with the kept rows.
  const both = planQuestion([safe, part])!;
  assert.equal(both.confirm, "Delete Permanently");
  assert.match(both.message, /The same step also moves 4 kept items to the Trash\./);
  assert.ok(both.message.endsWith(`${HISTORY} ${STARTS_FRESH} ${SETTINGS}`));
  const yoursRows = sectionsOf(groupsOf(now), "all", new Map()).find((section) => section.key === "yours")!.rows;
  const zip = yoursRows.find((row) => row.entry.path.endsWith("old.zip"))!.entry;
  const yours = cleanPlan(sectionsOf(groupsOf(now), "all", toggleTick("yours", zip, new Map()))).filter(
    (candidate) => candidate.key === "yours",
  );
  assert.deepEqual(
    yours.map((candidate) => candidate.how),
    ["trash"],
  );
  assert.equal(planQuestion(yours), undefined);
});

test("a Keep move kept past a reopen is read back, and what it moved leaves the kept answer, with what was inside it", () => {
  const run: DiskRun = {
    token: "KEEP",
    key: "keep",
    verb: "Moving to the Trash",
    rows: [
      { id: "K1", path: CONTAINER, bytes: 4 * GB },
      { id: "W", path: WORKTREE, bytes: 3 * GB },
    ],
    permanent: false,
    startedAt: 1_000,
    answerFile: "/Volumes/x/answer-KEEP.json",
    sessionID: "S-128",
  };
  // Free Disk keeps a run so a reopen in the middle of it knows which rows are going.
  assert.deepEqual(parseDiskRun(JSON.parse(JSON.stringify(run))), run);
  // A Scan row inside the worktree goes with it.
  const inside = {
    id: "N",
    label: "node_modules",
    path: `${WORKTREE}/node_modules`,
    sizeBytes: 1 * GB,
    defaultSelected: true,
    tier: "recommended",
    group: "rebuildable",
  };
  const disk: DiskScan = {
    ...now,
    sections: [{ ...now.sections[0], items: [...now.sections[0].items, inside] }],
  };
  const kept = { at: 500, data: { disk } };
  const moved = {
    ok: true,
    cleanedCount: 2,
    failedCount: 0,
    movedToTrashBytes: 9 * GB,
    permanentlyDeletedBytes: 0,
    blockedCount: 0,
    nextSessionID: "S-NEXT",
  };
  const after = keptAfterRun(kept, run, { phase: "ended", answer: moved }, 2_000)!;
  assert.equal(after.data.disk.sessionID, "S-NEXT");
  assert.deepEqual(
    after.data.disk.keep?.rows.map((row) => row.id),
    ["K2", "K3", "K4", "K5"],
  );
  assert.deepEqual(
    after.data.disk.sections[0].items.map((item) => item.id),
    ["A", "B"],
  );
  // Refused (Mint's answer names it): the row stays, and so does what is inside it.
  const refused = keptAfterRun(
    kept,
    run,
    {
      phase: "ended",
      answer: { ...moved, cleanedCount: 1, failedCount: 1, failures: [{ path: WORKTREE, reason: "Quit Git first" }] },
    },
    2_000,
  )!;
  assert.deepEqual(
    refused.data.disk.keep?.rows.map((row) => row.id),
    ["W", "K2", "K3", "K4", "K5"],
  );
  assert.deepEqual(
    refused.data.disk.sections[0].items.map((item) => item.id),
    ["A", "B", "W", "N"],
  );
});

test("the walk of 12-31: a Keep row with no place of its own ends at its reason, with no dot after it", async () => {
  const { whyAndWhere } = await import("../src/mint-cli.ts");
  assert.equal(whyAndWhere("Many folders together", ""), "Many folders together");
  assert.equal(whyAndWhere("In use", "/Applications/Mint.app"), "In use · /Applications/Mint.app");
  assert.equal(whyAndWhere(undefined, "/Applications/Mint.app"), "/Applications/Mint.app");
});
