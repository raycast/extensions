// V-T1 (VM walk 12-03): Free Disk read "26.0 GB can come back" (Safe to clean 18.6 + Yours 7.4; Optimizable "—") while
// Mac Status read "22.4 GB can come back" (Optimizable 3.8 from the Disk page + Safe to clean 18.6), for one Mac at one
// moment. Yukun, 2026-12-03, about 12:20 PST, asked "Shall I go with my three picks: 22.4 GB total, back to the
// command, Sonoma?": "Yes, use those". So both commands show one Disk total, Optimizable + Safe to clean; Yours, What
// Mint did not sort and Keep are never in it; Optimizable follows Mac Status's 2026-11-23 rule (`pageOptimizable`) in
// both. Each test calls what the commands decide, through the same modules the views call.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import * as list from "../src/free-disk-list.ts";
import * as panes from "../src/free-disk-panes.ts";
import * as saved from "../src/mint-saved.ts";
import { answerToKeep } from "../src/recent-answer.ts";
import { bucketsOf, type DiskScan, type OptimizeScan } from "../src/mint-panes.ts";

const GB = 1_000_000_000;
type Item = DiskScan["sections"][number]["items"][number];
const item = (id: string, path: string, sizeBytes: number, group?: string, tier = "needs-review"): Item => ({
  id,
  label: id,
  path,
  sizeBytes,
  defaultSelected: group === "rebuildable",
  tier: group === "rebuildable" ? "recommended" : tier,
  group,
});

/** The walk's Mac, in small: Safe to clean 18.6 GB, Yours 7.4 GB, Keep 2.1 GB; no copies looked at in Raycast. */
const scan: DiskScan = {
  sessionID: "SCAN",
  sections: [
    {
      id: "developer",
      title: "Developer",
      items: [
        item("S1", "/Users/person/Library/Developer/Xcode/DerivedData", 12.1 * GB, "rebuildable"),
        item("S2", "/Users/person/.npm/_cacache", 6.5 * GB, "rebuildable"),
      ],
    },
    {
      id: "downloads",
      title: "Downloads",
      items: [
        item("Y1", "/Users/person/Downloads/Windows11.iso", 6 * GB, "clutter"),
        item("Y2", "/Users/person/Downloads/Ubuntu.iso", 1.4 * GB, "clutter"),
      ],
    },
    {
      id: "photos",
      title: "Photos",
      items: [item("K1", "/Users/person/Pictures/Photos Library", 2.1 * GB, "personal")],
    },
  ],
};
/** Raycast's own copies look: 4.5 GB of one idle file. */
const copies: OptimizeScan = {
  sessionID: "COPIES",
  includesCompressions: true,
  items: [
    {
      id: "P1",
      path: "/Users/person/Movies/clip.mov",
      estimatedSavingBytes: 4.5 * GB,
      kind: "compression",
      reason: "Not opened in 90 days",
    },
  ],
};

// Times: Mint looked at copies at 09:00, its Disk page drew 3.8 GB of Optimizable at 10:00, the Scan answered 11:00.
const at = (hour: number, minute = 0) => Date.UTC(2026, 11, 3, hour, minute);
const COPIES_AT = at(9);
const PAGE_AT = at(10);
const SCANNED = at(11);
const NOW = at(11, 5);
const PAGE_BYTES = 3.8 * GB;
/** The Disk page's Optimizable figure as both commands read it: newer than Mint's last look at copies. */
const page = { bytes: PAGE_BYTES, at: PAGE_AT, copiesAt: COPIES_AT };
/** The same figure once Mint has looked at copies after the page drew it: not known ("—"). */
const stalePage = { bytes: PAGE_BYTES, at: PAGE_AT, copiesAt: at(10, 30) };

/** Free Disk's sections for an answer, as the view builds them (`bucketsOf` with Keep, `sectionsOf`). */
function freeDiskSections(disk: DiskScan | undefined, looked?: OptimizeScan, ticks: list.Ticks = new Map()) {
  return list.sectionsOf(
    bucketsOf(disk, looked, true, undefined, true).map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: bucket.key === "optimizable" ? Boolean(looked) : Boolean(disk),
      receipt: false,
    })),
    "all",
    ticks,
  );
}

/** Free Disk's four places that say the Disk total: the search bar, the Scan row's subtitle, the Disk line, the pane. */
function freeDiskSays(sections: list.Section[], figure: typeof page) {
  const status = list.freeDiskStatus({
    now: NOW,
    reading: false,
    receipts: [],
    listedAt: SCANNED,
    listed: true,
    freeable: panes.freeableBytes(sections, figure),
  });
  const summary = panes.scanSummary({
    status,
    sections,
    now: NOW,
    listedAt: SCANNED,
    scanning: {},
    receipts: {},
    page: figure,
  });
  return {
    search: status.placeholder,
    subtitle: status.subtitle,
    disk: panes.diskLine(sections, figure),
    pane: `${summary.figure} ${summary.caption}`,
  };
}

/**
 * Mac Status's Disk total for the same answer, as the view reads it: Free Disk's kept answer for Safe to clean, its
 * kept copies for Optimizable (`keptCopies`, round 9), then `diskTotal`.
 */
function macStatusSays(looked: OptimizeScan | undefined, figure: typeof page) {
  const kept = answerToKeep({
    at: SCANNED,
    disk: scan,
    copies: looked,
    partitioned: true,
    diskSession: "SCAN",
    copiesSpent: false,
  })!;
  // Mac Status takes Free Disk's figures (`freeDiskFigures`), as in the walk.
  const figures = list.freeDiskFigures(kept, true);
  assert.ok(figures, "Mac Status reads Free Disk's answer");
  const total = saved.diskTotal({
    looked: list.keptOptimizable(list.keptCopies({ kept, now: NOW }), true),
    page: figure.bytes,
    pageAt: figure.at,
    copiesAt: figure.copiesAt,
    safeToClean: figures.safeToCleanBytes,
  });
  return {
    total,
    search: saved.statusSearchLine({ getBack: total.getBack, answered: true, onFor: [], now: NOW }),
  };
}

test("V-T1: Free Disk and Mac Status give one Disk total for the walk's answer, 22.4 GB", () => {
  const sections = freeDiskSections(scan);
  const free = freeDiskSays(sections, page);
  assert.deepEqual(free, {
    search: "22.4 GB can come back · last Scan 5 min ago",
    subtitle: "22.4 GB can come back",
    disk: "22.4 GB can come back",
    pane: "22.4 GB can come back",
  });
  const status = macStatusSays(undefined, page);
  assert.equal(status.total.getBack, 22.4 * GB);
  assert.equal(status.total.optimizable, PAGE_BYTES);
  assert.equal(status.search, "22.4 GB can come back · Auto Care off");
  // One function decides it: Free Disk's figure is Mac Status's.
  assert.equal(panes.freeableBytes(sections, page), status.total.getBack);
});

test("V-T1: with Raycast's own copies look listed, both count the rows it found, never the page's figure", () => {
  const sections = freeDiskSections(scan, copies);
  assert.equal(panes.freeableBytes(sections, page), 23.1 * GB);
  assert.equal(freeDiskSays(sections, page).disk, "23.1 GB can come back");
  const status = macStatusSays(copies, page);
  assert.equal(status.total.getBack, 23.1 * GB);
  assert.equal(status.total.optimizable, 4.5 * GB);
});

test("V-T1: Yours is never in the Disk total, however many of its rows are chosen; Keep and the unsorted neither", () => {
  const all = panes.freeDiskTotal(freeDiskSections(scan), page);
  // Choose every Yours row: its chosen figure (7.4 GB) is Yours' own; the total does not move.
  const yours = freeDiskSections(scan).find((section) => section.key === "yours")!;
  const ticks = list.tickAll(
    "yours",
    yours.rows.map((row) => row.entry),
    true,
    new Map(),
  );
  const chosen = freeDiskSections(scan, undefined, ticks);
  const yoursChosen = chosen.find((section) => section.key === "yours")!;
  assert.equal(yoursChosen.tickedBytes, 7.4 * GB);
  assert.equal(panes.freeDiskTotal(chosen, page).getBack, all.getBack);
  assert.equal(all.getBack, 22.4 * GB);
  // Yours keeps its own size in its own section, and its rows can still be chosen and moved to the Trash.
  assert.equal(yoursChosen.bytes, 7.4 * GB);
  const plan = list.cleanPlan([yoursChosen])[0];
  assert.equal(plan?.how, "trash");
  assert.equal(plan?.entries.length, 2);
  // A Mint that states no groups sorts nothing: its unsorted rows ("look") are not in the total either.
  const ungrouped: DiskScan = {
    sessionID: "OLD",
    sections: [
      {
        id: "s",
        title: "S",
        items: [item("A", "/Users/person/a", 2 * GB, undefined, "recommended"), item("B", "/Users/person/b", 5 * GB)],
      },
    ],
  };
  const older = list.sectionsOf(
    bucketsOf(ungrouped, undefined, false, undefined, true).map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: bucket.key !== "optimizable",
      receipt: false,
    })),
    "all",
    new Map(),
  );
  assert.equal(older.find((section) => section.key === "look")?.bytes, 5 * GB);
  assert.equal(panes.freeableBytes(older, {}), 2 * GB);
});

test('V-T1: Optimizable "—" counts nothing in both, and reads "—" in both', () => {
  const sections = freeDiskSections(scan);
  // Mint looked at copies after its Disk page drew: the page's 3.8 GB no longer says what Mint knows.
  assert.equal(panes.freeableBytes(sections, stalePage), 18.6 * GB);
  assert.equal(freeDiskSays(sections, stalePage).disk, "18.6 GB can come back");
  const optimizable = sections.find((section) => section.key === "optimizable")!;
  const counted = panes.freeDiskTotal(sections, stalePage).optimizable;
  assert.equal(counted, undefined);
  assert.equal(panes.leftRow(optimizable, { counted }).size, "—");
  const status = macStatusSays(undefined, stalePage);
  assert.equal(status.total.getBack, 18.6 * GB);
  assert.equal(status.total.optimizable, undefined);
  assert.equal(status.total.optimizableUnknown, true);
  // With the page's figure counted, Free Disk's Optimizable row shows it as Mac Status's row does, never "—".
  const shown = panes.freeDiskTotal(sections, page).optimizable;
  assert.equal(shown, PAGE_BYTES);
  assert.deepEqual(
    {
      size: panes.leftRow(optimizable, { counted: shown }).size,
      tag: panes.leftRow(optimizable, { counted: shown }).tag?.text,
    },
    { size: "3.8 GB", tag: "Scan" },
  );
  const bar = panes
    .scanSummary({
      status: list.freeDiskStatus({
        now: NOW,
        reading: false,
        receipts: [],
        listedAt: SCANNED,
        listed: true,
        freeable: 0,
      }),
      sections,
      now: NOW,
      listedAt: SCANNED,
      scanning: {},
      receipts: {},
      page,
    })
    .bars.find((one) => one.title === "Optimizable")!;
  assert.equal(bar.figure, "3.8 GB");
  assert.equal(bar.bytes, PAGE_BYTES);
});

test("V-T1: one rule in one place: both views call it, and no second sum of the buckets is left", () => {
  const source = (name: string) => readFileSync(join(import.meta.dirname, "..", "src", name), "utf8");
  const scanView = source("mint-scan.tsx");
  const statusView = source("mint-status.tsx");
  const paneSource = source("free-disk-panes.ts");
  // Free Disk's total is `diskTotal` over its listed sections; Mac Status calls `diskTotal` itself.
  assert.match(paneSource, /export function freeDiskTotal\([\s\S]*?diskTotal\(\{/);
  assert.match(scanView, /freeDiskTotal\(sections, pageFigure\)/);
  // Optimizable from where Free Disk lists it (round 9): its kept answer's copies or the look kept alone.
  assert.match(statusView, /diskTotal\(\{\s*looked: freeDiskLook\.optimizable,/);
  assert.match(statusView, /keptOptimizable\(copies, grouped\)/);
  assert.match(
    statusView,
    /const copies = keptCopies\(\{ kept, alone: readRecent<CopiesLook>\(copiesLookKey\(keptKey\)\), now \}\);/,
  );
  assert.match(
    scanView,
    /const copiesKept = keptCopies\(\{ kept: hourKept, alone: keptAlone\.current, now: Date\.now\(\) \}\);/,
  );
  // Neither view resolves Optimizable for the total on its own any more, nor sums every bucket but Keep.
  assert.doesNotMatch(statusView, /freeDisk\?\.optimizableBytes \?\? pageOptimizable\(/);
  assert.doesNotMatch(paneSource, /section\.key === "keep" \? 0 : section\.bytes/);
});

// Follow-up, the lead's check of 12-03: with only Yours listed, and Optimizable and Safe to clean never looked at, Free
// Disk said "Nothing to free at this Scan" (before this branch, "7.4 GB can come back"). "Nothing to free" and "None"
// may show only when every part of the total was looked at and holds 0. A part not looked at reads "—"; the screen
// says what is known. W3-DA stays: Safe to clean listed with Optimizable unknown still shows a total.

/** Free Disk's sections with each group's state given, through the view's own `bucketsOf` and `sectionsOf`. */
function sectionsWith(
  disk: DiskScan | undefined,
  looked: OptimizeScan | undefined,
  state: (key: string) => Partial<list.GroupInput> = () => ({}),
) {
  return list.sectionsOf(
    bucketsOf(disk, looked, true, undefined, true).map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: bucket.key === "optimizable" ? Boolean(looked) : Boolean(disk),
      receipt: false,
      ...state(bucket.key),
    })),
    "all",
    new Map(),
  );
}
const only = (sessionID: string, items: Item[]): DiskScan => ({
  sessionID,
  sections: [{ id: "s", title: "S", items }],
});
const yoursOnly = only("YOURS", [item("Y1", "/Users/person/Downloads/Windows11.iso", 7.4 * GB, "clutter")]);
const keepOnly = only("KEEP", [item("K1", "/Users/person/Pictures/Photos Library", 2.1 * GB, "personal")]);
const noCopies: OptimizeScan = { sessionID: "NONE", includesCompressions: true, items: [] };
const MENU_SAYS_NOTHING = { at: SCANNED, reclaimableBytes: 0 };

/** Mac Status for the same parts: `diskTotal`, its search bar with Mint's menu bar saying 0. */
function macStatusFor(parts: { looked?: number; safeToClean?: number; figure?: typeof page }) {
  const figure = parts.figure ?? stalePage;
  const total = saved.diskTotal({
    looked: parts.looked,
    page: figure.bytes,
    pageAt: figure.at,
    copiesAt: figure.copiesAt,
    safeToClean: parts.safeToClean,
  });
  const search = saved.statusSearchLine({
    getBack: total.getBack,
    known: total.known,
    answered: true,
    menuBar: MENU_SAYS_NOTHING,
    onFor: [],
    now: NOW,
  });
  return { total, search };
}

test("follow-up: only Yours listed, Optimizable and Safe to clean not looked at: no claim of nothing anywhere", () => {
  // The lead's probe, built through the real modules: Safe to clean's look never answered.
  const sections = sectionsWith(yoursOnly, undefined, (key) => (key === "safeToClean" ? { answered: false } : {}));
  assert.deepEqual(
    sections.map((section) => [section.key, section.state]),
    [
      ["optimizable", "offer"],
      ["safeToClean", "offer"],
      ["yours", "rows"],
    ],
  );
  assert.equal(panes.freeDiskTotal(sections, stalePage).getBack, undefined);
  assert.deepEqual(freeDiskSays(sections, stalePage), {
    search: "Last Scan 5 min ago",
    subtitle: "",
    disk: "—",
    pane: "— can come back",
  });
  // The same while a new Scan runs and the last one listed only Yours: Safe to clean is being looked at again.
  const again = sectionsWith(yoursOnly, undefined, (key) => (key === "safeToClean" ? { scanning: true } : {}));
  assert.equal(again.find((section) => section.key === "safeToClean")?.state, "scanning");
  assert.equal(panes.diskLine(again, stalePage), "—");
  // Mac Status with nothing known: no total, Mint's own line as before.
  const status = macStatusFor({});
  assert.equal(status.total.getBack, undefined);
  assert.equal(status.total.known, false);
  assert.equal(status.search, "Nothing to free right now · last Scan 5 min ago");
});

test("follow-up: only Keep listed, Safe to clean looked at and empty, Optimizable not: no claim of nothing", () => {
  const sections = sectionsWith(keepOnly, undefined);
  assert.deepEqual(
    sections.map((section) => [section.key, section.state]),
    [
      ["optimizable", "offer"],
      ["safeToClean", "nothing"],
      ["yours", "nothing"],
      ["keep", "rows"],
    ],
  );
  assert.deepEqual(freeDiskSays(sections, stalePage), {
    search: "Last Scan 5 min ago",
    subtitle: "",
    disk: "—",
    pane: "— can come back",
  });
  const status = macStatusFor({ safeToClean: 0 });
  assert.equal(status.total.getBack, undefined);
  assert.equal(status.total.optimizableUnknown, true);
  assert.equal(status.total.known, true);
  // Mint's menu bar says 0; Mac Status does not repeat "Nothing to free" while Optimizable is not known.
  assert.equal(status.search, "Auto Care off");
  // With the Disk page's figure counted, both say what is known: 3.8 GB.
  assert.equal(freeDiskSays(sections, page).disk, "3.8 GB can come back");
  assert.equal(macStatusFor({ safeToClean: 0, figure: page }).search, "3.8 GB can come back · Auto Care off");
});

test("follow-up: Optimizable listed, Safe to clean not looked at: both say what is known, Safe to clean reads —", () => {
  const sections = sectionsWith(undefined, copies);
  assert.equal(sections.find((section) => section.key === "safeToClean")?.state, "offer");
  assert.equal(panes.freeDiskTotal(sections, stalePage).getBack, 4.5 * GB);
  assert.equal(panes.diskLine(sections, stalePage), "4.5 GB can come back");
  const status = macStatusFor({ looked: 4.5 * GB });
  assert.equal(status.total.getBack, 4.5 * GB);
  assert.equal(status.total.safeToCleanUnknown, true);
  assert.equal(status.search, "4.5 GB can come back · Auto Care off");
  // W3-DA, unchanged: Safe to clean listed with Optimizable not known still shows a total, Optimizable "—".
  const w3 = macStatusFor({ safeToClean: 18.5 * GB });
  assert.deepEqual(
    [w3.total.getBack, w3.total.optimizableUnknown, w3.total.safeToCleanUnknown],
    [18.5 * GB, true, false],
  );
});

test("follow-up: both looked at and both 0: then, and only then, nothing to free", () => {
  const sections = sectionsWith(yoursOnly, noCopies);
  assert.deepEqual(
    sections.slice(0, 2).map((section) => [section.key, section.state]),
    [
      ["optimizable", "nothing"],
      ["safeToClean", "nothing"],
    ],
  );
  assert.equal(panes.freeDiskTotal(sections, stalePage).getBack, 0);
  assert.deepEqual(freeDiskSays(sections, stalePage), {
    search: "Nothing to free at this Scan · last Scan 5 min ago",
    subtitle: "Nothing to free at this Scan",
    disk: "Nothing to free at this Scan",
    pane: "None can come back",
  });
  const status = macStatusFor({ looked: 0, safeToClean: 0 });
  assert.equal(status.total.getBack, 0);
  assert.equal(status.search, "0 B can come back · Auto Care off");
});

test("follow-up: Mac Status's rows read — for a part not known, and its total rule is diskTotal's", () => {
  const statusView = readFileSync(join(import.meta.dirname, "..", "src", "mint-status.tsx"), "utf8");
  assert.match(statusView, /const noGroups = !known && /);
  assert.match(statusView, /key === "optimizable" \? optimizableUnknown : safeToCleanUnknown/);
  assert.match(statusView, /statusSearchLine\(\{\s*getBack,\s*known,/);
});
