// Free Disk's buckets, from Yukun's recording of 2026-11-23 08:32 (DZG-912): the 45 rows Mint already had were never
// listed (f_016, f_034), they sat one ↵ further in (f_007), and a Scan at 14% started over from 0% after a visit to
// Mac Status (f_029 → f_036). Drawn in two panes since the canvas she approved that day. Each test calls what the
// command draws or decides.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  FINISHED_MS,
  cleanPlan,
  freeDiskStatus,
  isTicked,
  keptForStamp,
  planQuestion,
  planTitle,
  sectionsOf,
  tickAll,
  toggleTick,
  type GroupInput,
  type Section,
  type StatusInput,
} from "../src/free-disk-list.ts";
import {
  SCAN_ROW,
  headCaption,
  freeableBytes,
  leftRow,
  paneActions,
  paneBanner,
  scanSummary,
} from "../src/free-disk-panes.ts";
import { followRun, followsLook, parseLookRun, runPhase, type LookRun } from "../src/disk-run.ts";
import { processRuns, runMintSurfaceToFile } from "../src/mint-cli.ts";
import { bucketsOf, type Bucket, type BucketKey, type DiskScan, type OptimizeScan } from "../src/mint-panes.ts";
import { lastScanStamp } from "../src/mint-saved.ts";

const FOURTEEN_MINUTES = 14 * 60_000;

/** Mint's last Scan as `disk.saved` lists it: Safe to clean (one row the Disk page blocks), and Yours. */
const savedScan: DiskScan = {
  sessionID: "SAVED-1",
  sections: [
    {
      id: "developer",
      title: "Developer",
      items: [
        {
          id: "A",
          label: "Codex runtime cache",
          path: "/Users/y/.cache/codex-runtimes",
          sizeBytes: 1_713_631_232,
          defaultSelected: true,
          tier: "recommended",
          group: "rebuildable",
          chip: "Caches",
        },
        {
          id: "B",
          label: "mint-analytics-etl-refresh",
          path: "/private/tmp/mint-analytics-etl-refresh",
          sizeBytes: 1_800_000_000,
          defaultSelected: true,
          tier: "recommended",
          group: "rebuildable",
          chip: "Developer junk",
        },
        {
          id: "C",
          label: "Unreferenced Git objects — TradingPlatform",
          path: "/Users/y/github/TradingPlatform/.git/objects",
          sizeBytes: 13_700_000_000,
          defaultSelected: true,
          tier: "recommended",
          group: "rebuildable",
          chip: "Developer junk",
          blockedReason: "Git is working in this repository",
        },
        {
          id: "D",
          label: "Old installer",
          path: "/Users/y/Downloads/Setup.dmg",
          sizeBytes: 900_000_000,
          defaultSelected: false,
          tier: "needs-review",
          group: "clutter",
          chip: "Installers",
        },
      ],
    },
  ],
};
const copies: OptimizeScan = {
  sessionID: "COPIES-1",
  includesCompressions: true,
  items: [
    {
      id: "K1",
      path: "/Users/y/Movies/clip.mov",
      estimatedSavingBytes: 400_000_000,
      kind: "compression",
      reason: "Not opened in 90 days",
    },
  ] as OptimizeScan["items"],
};

const group = (bucket: Bucket, over: Partial<GroupInput> = {}): GroupInput => ({
  bucket,
  gone: new Set(),
  reading: false,
  scanning: false,
  answered: true,
  receipt: false,
  ...over,
});

/** What ↵ does on a bucket's row, as the command decides it: the first of `paneActions`. */
const enter = (section: Section, over: Partial<Parameters<typeof paneActions>[1]> = {}) =>
  paneActions(section.key, {
    section,
    part: cleanPlan([section])[0],
    busy: false,
    lookOn: false,
    ownLook: false,
    needsLook: false,
    ...over,
  })[0]?.kind;

test("Mint's last Scan is listed at once from what was kept for the same last-scan.json; never a Scan offer while it is read", () => {
  // What `disk.saved` answered before is listed at once while last-scan.json is unchanged…
  const kept = { stamp: "1373858:1795450320000", data: { available: true, ...savedScan } };
  assert.deepEqual(keptForStamp(kept, "1373858:1795450320000"), kept.data);
  // …and not once a Scan or a clean has written it again.
  assert.equal(keptForStamp(kept, "1290000:1795452000000"), undefined);
  assert.equal(keptForStamp(kept, undefined), undefined);
  // The stamp is last-scan.json's size and time.
  const home = mkdtempSync(join(tmpdir(), "mint-home-"));
  const before = process.env.HOME;
  try {
    process.env.HOME = home;
    assert.equal(lastScanStamp(), undefined);
    const file = join(home, "Library", "Application Support", "Mint", "last-scan.json");
    mkdirSync(join(home, "Library", "Application Support", "Mint"), { recursive: true });
    writeFileSync(file, "{}");
    utimesSync(file, new Date("2026-11-23T16:12:00Z"), new Date("2026-11-23T16:12:00Z"));
    assert.equal(lastScanStamp(), `2:${Date.parse("2026-11-23T16:12:00Z")}`);
  } finally {
    process.env.HOME = before;
    rmSync(home, { recursive: true, force: true });
  }
  // Listed at once: the kept rows, ticked, and ↵ frees them (no "Scan Safe to Clean" as at f_016).
  const buckets = bucketsOf(kept.data, undefined, true);
  const sections = sectionsOf(
    buckets.map((bucket) => group(bucket, { answered: bucket.key !== "optimizable" })),
    "all",
    new Map(),
  );
  const safe = sections.find((section) => section.key === "safeToClean")!;
  assert.equal(safe.state, "rows");
  assert.equal(safe.rows.length, 3);
  assert.equal(enter(safe), "free");
  // Nothing kept and Mint still answering: one row that waits, and ↵ there does nothing.
  const waiting = sectionsOf(
    bucketsOf(undefined, undefined, true).map((bucket) =>
      group(bucket, { reading: bucket.key !== "optimizable", answered: false }),
    ),
    "all",
    new Map(),
  );
  const read = waiting.find((section) => section.key === "safeToClean")!;
  assert.equal(read.state, "reading");
  assert.equal(enter(read), "openMint");
  // Optimizable, with nothing known, offers its own look and nothing else.
  const optimizable = waiting.find((section) => section.key === "optimizable")!;
  assert.equal(optimizable.state, "offer");
  assert.equal(enter(optimizable), "scanGroup");
});

test("the buckets in the Disk page's order, an empty Keep left out; ↵ on a bucket frees its own chosen items", () => {
  const buckets = bucketsOf(savedScan, copies, true);
  const sections = sectionsOf(
    buckets.map((bucket) => group(bucket)),
    "all",
    new Map(),
  );
  assert.deepEqual(
    sections.map((section) => section.key),
    ["optimizable", "safeToClean", "yours"],
  );
  const plan = cleanPlan(sections);
  // One ↵: Safe to clean deleted (largest first, as listed), Optimizable optimized; Yours starts unticked.
  assert.deepEqual(
    plan.map((part) => [part.key, part.how, part.entries.map((entry) => entry.id)]),
    [
      ["safeToClean", "clean", ["B", "A"]],
      ["optimizable", "optimize", ["K1"]],
    ],
  );
  assert.equal(planTitle(plan), "Free 3.9 GB · 3 Items");
  assert.equal(planTitle([plan[0]]), "Clean 2 Items");
  const question = planQuestion(plan)!;
  assert.equal(question.title, "Delete 3.5 GB permanently?");
  assert.match(question.message, /^2 items, not moved to the Trash\. Mint checks each one again before it acts\./);
  assert.match(question.message, /also optimizes 1 file, deleting none\.$/);
  // Optimizing alone asks nothing, as before.
  assert.equal(planQuestion([plan[1]]), undefined);
  // ↵ on a bucket frees only its own chosen items: Safe to clean's 2, never another bucket's ticks; on Yours, with
  // nothing chosen there, it opens Choose Items….
  const safe = sections.find((section) => section.key === "safeToClean")!;
  const yours = sections.find((section) => section.key === "yours")!;
  assert.deepEqual(
    cleanPlan([safe]).map((part) => [part.key, part.entries.length]),
    [["safeToClean", 2]],
  );
  assert.equal(enter(safe), "free");
  assert.equal(enter(yours), "choose");
  // Its row and its pane say what is chosen.
  assert.equal(leftRow(safe).tag?.text, "2");
  assert.match(headCaption(safe), /^[\d.]+ [KMGT]?B · 2 of 3 chosen$/);
  // While a run goes on, ↵ frees nothing.
  assert.equal(enter(safe, { busy: true }), "openMint");
});

test("tick, untick, a whole group, and what ↵ then frees", () => {
  const buckets = bucketsOf(savedScan, copies, true);
  const safe = buckets.find((bucket) => bucket.key === "safeToClean")!;
  const yours = buckets.find((bucket) => bucket.key === "yours")!;
  const [codex, , git] = [...safe.entries].sort((a, b) => a.id.localeCompare(b.id));
  const installer = yours.entries[0];
  // The Disk page's ticks: Safe to clean on but a row it blocks, Yours off.
  assert.equal(isTicked("safeToClean", codex, new Map()), true);
  assert.equal(isTicked("safeToClean", git, new Map()), false);
  assert.equal(isTicked("yours", installer, new Map()), false);
  // ⌘T on the Codex row leaves it out; again chooses it.
  let ticks = toggleTick("safeToClean", codex, new Map());
  assert.equal(isTicked("safeToClean", codex, ticks), false);
  assert.equal(isTicked("safeToClean", codex, toggleTick("safeToClean", codex, ticks)), true);
  // ⌘T on the installer chooses it: it goes to the Trash with the same ↵, after the delete.
  ticks = toggleTick("yours", installer, ticks);
  const sections = () =>
    sectionsOf(
      buckets.map((bucket) => group(bucket)),
      "all",
      ticks,
    );
  assert.deepEqual(
    cleanPlan(sections()).map((part) => [part.key, part.how, part.entries.map((entry) => entry.id)]),
    [
      ["safeToClean", "clean", ["B"]],
      ["yours", "trash", ["D"]],
      ["optimizable", "optimize", ["K1"]],
    ],
  );
  assert.match(planQuestion(cleanPlan(sections()))!.message, /also moves 1 item to the Trash and optimizes 1 file/);
  // ⌘⇧T leaves out all of Safe to clean; again chooses all of it, the blocked row included.
  ticks = tickAll("safeToClean", safe.entries, false, ticks);
  assert.deepEqual(
    cleanPlan(sections()).map((part) => part.key),
    ["yours", "optimizable"],
  );
  ticks = tickAll("safeToClean", safe.entries, true, ticks);
  assert.deepEqual(
    cleanPlan(sections())[0]
      .entries.map((entry) => entry.id)
      .sort(),
    ["A", "B", "C"],
  );
  // Nothing ticked anywhere: ↵ on a row chooses it.
  const none = buckets.reduce<Map<string, boolean>>(
    (current, bucket) => tickAll(bucket.key, bucket.entries, false, current),
    new Map(),
  );
  const cleared = sectionsOf(
    buckets.map((bucket) => group(bucket)),
    "all",
    none,
  );
  assert.deepEqual(cleanPlan(cleared), []);
  assert.equal(enter(cleared.find((section) => section.key === "safeToClean")!), "choose");
  // A group being looked at again waits, and so does a row a run is removing.
  const held = cleanPlan(
    sections(),
    (key) => key === "optimizable",
    (entry) => entry.id === "B",
  );
  assert.deepEqual(
    held.map((part) => [part.key, part.entries.map((entry) => entry.id)]),
    [
      ["safeToClean", ["C", "A"]],
      ["yours", ["D"]],
    ],
  );
  // Rows a run took fold away; an emptied group shows its receipt.
  const gone = new Set(["A", "B", "C"]);
  const after = sectionsOf(
    buckets.map((bucket) => group(bucket, { gone, receipt: bucket.key === "safeToClean" })),
    "all",
    ticks,
  );
  const freed = after.find((section) => section.key === "safeToClean")!;
  assert.equal(freed.state, "freed");
  assert.equal(leftRow(freed, { receipt: { bytes: 17_213_631_232, text: "freed" } }).tag?.text, "−17.2 GB");
  assert.equal(enter(freed), "rescan");
});

test("a Scan goes on when Free Disk closes, and the next opening follows it where it is", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mint-look-"));
  let request: Promise<unknown> | undefined;
  try {
    // A stand-in for mint-cli: a Disk Scan that answers after a moment, on its own output.
    const cli = join(dir, "mint-cli");
    const answer = JSON.stringify({ schemaVersion: 2, capability: "surface.v1", ok: true, ...savedScan });
    writeFileSync(cli, `#!/bin/sh\nsleep 0.8\nprintf '%s' '${answer}'\n`);
    chmodSync(cli, 0o755);
    const file = join(dir, "runs", "look-T.json");
    const record: LookRun = { kind: "disk", token: "T", startedAt: Date.now(), answerFile: file };
    let pid: number | undefined;
    // Free Disk starts the Scan, then Yukun opens Mac Status: nothing waits for this request any more. The test keeps
    // hold of it only to let it finish before its folder is removed (it reads the answer file once its process ends).
    request = runMintSurfaceToFile(
      cli,
      { action: "disk.scan", progressToken: "T" },
      file,
      10_000,
      (started) => (pid = started),
      async () => true,
    ).catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const kept = parseLookRun(JSON.parse(JSON.stringify({ ...record, pid })))!;
    assert.equal(kept.pid, pid);
    const read = (path: string) => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return undefined;
      }
    };
    // Back in Free Disk: the Scan still runs, so this opening follows it (its token, its start) instead of a new one.
    const now = runPhase(kept, Date.now(), read, processRuns).phase;
    assert.equal(now, "running");
    assert.equal(followsLook(now, undefined, Date.now(), FOURTEEN_MINUTES), true);
    const ended = await followRun<DiskScan>(kept, read, processRuns, 50);
    assert.equal(ended.phase, "ended");
    if (ended.phase !== "ended") return;
    assert.equal(ended.answer.sessionID, "SAVED-1");
    // An answer written while no view was open is shown by the next opening while Mint holds its rows, not after.
    assert.equal(followsLook("ended", Date.now() - 60_000, Date.now(), FOURTEEN_MINUTES), true);
    assert.equal(followsLook("ended", Date.now() - FOURTEEN_MINUTES, Date.now(), FOURTEEN_MINUTES), false);
    assert.equal(followsLook("lost", undefined, Date.now(), FOURTEEN_MINUTES), false);
    assert.equal(parseLookRun({ ...record, kind: "memory" }), undefined);
  } finally {
    await request;
    rmSync(dir, { recursive: true, force: true });
  }
  // While it runs, the rows Free Disk had stay listed, and the bucket's pane says it is being looked at.
  const buckets = bucketsOf(savedScan, undefined, true);
  const scanning = sectionsOf(
    buckets.map((bucket) => group(bucket, { scanning: bucket.key !== "optimizable" })),
    "all",
    new Map(),
  );
  const safe = scanning.find((section) => section.key === "safeToClean")!;
  assert.equal(safe.state, "rows");
  const looking = freeDiskStatus({
    now: Date.now(),
    reading: false,
    receipts: [],
    listed: true,
    freeable: 0,
    scanning: { line: "Scanning · 14%", share: 0.14 },
  });
  assert.equal(
    paneBanner("safeToClean", { status: looking, scanning: { safeToClean: 0.14 }, hasRows: true })?.text,
    "Scanning 14% · showing the last Scan meanwhile",
  );
  // Its rows wait for the new ones: ↵ frees nothing there meanwhile.
  assert.deepEqual(
    cleanPlan(scanning, (key) => key !== "optimizable"),
    [],
  );
  // With nothing listed, the group is one row with its share, and ↵ does nothing.
  const empty = sectionsOf(
    bucketsOf(undefined, undefined, true).map((bucket) => group(bucket, { scanning: true, answered: false })),
    "all",
    new Map(),
  );
  assert.equal(empty[0].state, "scanning");
  assert.equal(enter(empty[0], { lookOn: true, ownLook: true }), "openMint");
  assert.equal(leftRow(empty[0], { scanning: 0.14 }).size, "14%");
  assert.equal(paneBanner(empty[0].key, { status: looking, scanning: { [empty[0].key]: 0.14 } })?.text, "Scanning 14%");
});

// Round 3 (Yukun, 2026-11-23: "明确的列出来所有的内容, 是不是重新扫描, 有明确的反馈").

/** Mint's last Scan with a Keep row (`retained`), a row with no group, and a Disk row Mint calls Optimizable. */
const withKeep: DiskScan = {
  sessionID: "SAVED-2",
  sections: [
    ...savedScan.sections,
    {
      id: "kept",
      title: "Large files",
      items: [
        {
          id: "E",
          label: "Photos Library",
          path: "/Users/y/Pictures/Photos Library.photoslibrary",
          sizeBytes: 5_000_000_000,
          defaultSelected: false,
          tier: "needs-review",
          group: "retained",
          chip: "In use",
        },
        {
          id: "F",
          label: "Unsorted",
          path: "/Users/y/Unsorted",
          sizeBytes: 1_000_000_000,
          defaultSelected: false,
          tier: "needs-review",
          group: null,
        },
        {
          id: "G",
          label: "Clone",
          path: "/Users/y/clone.bin",
          sizeBytes: 2_000_000_000,
          defaultSelected: false,
          tier: "needs-review",
          group: "optimizable",
        },
      ],
    },
  ],
};

test("every row Mint answered is listed: Keep read-only, as the Disk page's Keep drawer, and never freed", () => {
  // Mac Status and the other commands count what can be freed: no Keep for them.
  assert.deepEqual(
    bucketsOf(withKeep, undefined, true).map((bucket) => bucket.key),
    ["optimizable", "safeToClean", "yours"],
  );
  // Free Disk's list: Keep too, the catch-all (a row with no group lands there); a Disk row Mint calls Optimizable is
  // the copies look's, never acted on with the Scan's session.
  const buckets = bucketsOf(withKeep, undefined, true, undefined, true);
  assert.deepEqual(
    buckets.map((bucket) => [bucket.key, bucket.entries.map((entry) => entry.id)]),
    [
      ["optimizable", []],
      ["safeToClean", ["C", "B", "A"]],
      ["yours", ["D"]],
      ["keep", ["E", "F"]],
    ],
  );
  // An older Mint states no groups: its rows are "Needs a look", and there is no Keep to list.
  const older: DiskScan = {
    sessionID: "OLD",
    sections: [{ id: "s", title: "S", items: withKeep.sections[1].items.map(({ group: _, ...item }) => item) }],
  };
  assert.deepEqual(
    bucketsOf(older, undefined, false, undefined, true).map((bucket) => bucket.key),
    ["optimizable", "safeToClean", "look"],
  );
  // Read-only: never ticked, a tick never sticks, ↵ never frees it (↵ opens Mint; Show Items… lists it to show in
  // Finder), and "Choose All" of every bucket leaves it out.
  const everyTick = buckets.reduce<Map<string, boolean>>(
    (current, bucket) => tickAll(bucket.key, bucket.entries, true, current),
    new Map([["E", true]]),
  );
  const sections = sectionsOf(
    buckets.map((bucket) => group(bucket, { answered: bucket.key !== "optimizable" })),
    "all",
    everyTick,
  );
  const keep = sections.find((section) => section.key === "keep")!;
  assert.equal(sections.at(-1), keep);
  assert.deepEqual(
    keep.rows.map((row) => row.ticked),
    [false, false],
  );
  assert.equal(toggleTick("keep", keep.rows[0].entry, new Map()).get("E"), undefined);
  assert.deepEqual(
    cleanPlan(sections).map((part) => part.key),
    ["safeToClean", "yours"],
  );
  assert.deepEqual(
    paneActions("keep", { section: keep, busy: false, lookOn: false, ownLook: false, needsLook: false }).map(
      (action) => action.kind,
    ),
    ["openMint", "showItems", "rescan"],
  );
  assert.deepEqual([leftRow(keep).size, leftRow(keep).tag?.text], ["6.0 GB", "2 stay"]);
  assert.equal(headCaption(keep), "6.0 GB · 2 stay as they are");
  // Narrowed to Keep: its rows, nothing to free.
  assert.deepEqual(
    cleanPlan(
      sectionsOf(
        buckets.map((bucket) => group(bucket)),
        "keep",
        everyTick,
      ),
    ),
    [],
  );
  // Nothing in Keep: no section (it has nothing to offer).
  assert.ok(
    !sectionsOf(
      bucketsOf(savedScan, undefined, true, undefined, true).map((bucket) => group(bucket)),
      "all",
      new Map(),
    ).some((section) => section.key === "keep"),
  );
});

// The two panes (Yukun approved the canvas on 2026-11-23: "Yes, build it"): the five states on the Scan row, in the
// title and search bar, on each bucket's row and over its pane.
test("the Scan row, the title, each bucket's row and its banner say what is listed and what Mint is doing, in every state", () => {
  const NOW = Date.parse("2026-11-23T18:00:00Z");
  const minutes = (count: number) => NOW - count * 60_000;
  const listed = bucketsOf(withKeep, undefined, true, undefined, true);
  const nothing = bucketsOf(undefined, undefined, true, undefined, true);
  type Receipt = { bytes: number; text: string };
  type Run = {
    key: BucketKey;
    title: string;
    color: string;
    verb: string;
    done: number;
    total: number;
    bytes: number;
    share: number;
  };
  type Case = {
    buckets: Bucket[];
    groups?: (key: string) => Partial<GroupInput>;
    status: Partial<StatusInput>;
    scanning?: Partial<Record<BucketKey, number>>;
    run?: Run;
    receipts?: Partial<Record<BucketKey, Receipt>>;
  };
  const screen = ({ buckets, groups = () => ({}), status, scanning = {}, run, receipts = {} }: Case) => {
    const inputs = buckets.map((bucket) =>
      group(bucket, { answered: buckets === listed && bucket.key !== "optimizable", ...groups(bucket.key) }),
    );
    const sections = sectionsOf(inputs, "all", new Map());
    const shown = freeDiskStatus({
      now: NOW,
      reading: false,
      receipts: Object.values(receipts) as Receipt[],
      listed: buckets === listed,
      freeable: freeableBytes(sections),
      run,
      ...status,
    });
    const busy = Boolean(run);
    const lookOn = Object.keys(scanning).length > 0 || shown.kind === "reading";
    const summary = scanSummary({
      status: shown,
      sections,
      now: NOW,
      listedAt: status.listedAt,
      scanning,
      receipts,
      run,
    });
    return {
      title: shown.navigationTitle,
      search: shown.placeholder,
      scan: [
        shown.title,
        paneActions(SCAN_ROW, { busy, lookOn, ownLook: lookOn, needsLook: false, scanTitle: shown.action })[0].title,
        paneBanner(SCAN_ROW, { status: shown, run, scanning })?.text ?? "—",
        `${summary.figure} ${summary.caption}`,
      ],
      buckets: sections.map((section) => {
        const row = leftRow(section, {
          scanning: scanning[section.key],
          running: run?.key === section.key ? run : undefined,
          receipt: receipts[section.key],
        });
        const first = paneActions(section.key, {
          section,
          part: cleanPlan([section], (key) => scanning[key] !== undefined)[0],
          busy,
          lookOn,
          ownLook: scanning[section.key] !== undefined,
          needsLook: false,
        })[0];
        const banner = paneBanner(section.key, {
          status: shown,
          run,
          scanning,
          hasRows: section.state === "rows",
          receipt: receipts[section.key],
        });
        return [row.title, row.size, row.tag?.text ?? "—", first.title, banner?.text ?? "—"];
      }),
    };
  };
  const SEE = "Scanning 34% · showing the last Scan meanwhile";

  // Showing: a Scan within the hour, listed at once; ↵ on a bucket cleans its chosen items, on the Scan row scans.
  // "Can come back" is the Disk total, Optimizable + Safe to clean (V-T1, 12-03): Yours' 900 MB and Keep stay out.
  assert.deepEqual(screen({ buckets: listed, status: { listedAt: minutes(12) } }), {
    title: "Free Disk · last Scan 12 min ago",
    search: "17.2 GB can come back · last Scan 12 min ago",
    scan: ["Last Scan 12 min ago", "Scan Again", "—", "17.2 GB can come back"],
    buckets: [
      ["Optimizable", "—", "Scan", "Scan Optimizable", "—"],
      ["Safe to clean", "17.2 GB", "2", "Clean 2 Items", "—"],
      ["Yours", "900 MB", "0", "Choose Items…", "—"],
      ["Keep", "6.0 GB", "2 stay", "Open Mint", "—"],
    ],
  });
  // An older Scan (Mint keeps one a day, as the Disk page shows it): listed the same, its age on the Scan row.
  assert.deepEqual(screen({ buckets: listed, status: { listedAt: minutes(180) } }).scan.slice(0, 2), [
    "Last Scan 3 h ago",
    "Scan Again",
  ]);
  // No Scan: every bucket offers its own look; the Scan row offers the Disk page's Scan.
  assert.deepEqual(screen({ buckets: nothing, groups: () => ({ answered: false }), status: { listed: false } }), {
    title: "Free Disk",
    search: "Scan to see what can come back",
    scan: ["Scan to see what can come back", "Scan", "—", "— nothing to show yet"],
    buckets: [
      ["Optimizable", "—", "Scan", "Scan Optimizable", "—"],
      ["Safe to clean", "—", "Scan", "Scan Safe to Clean", "—"],
      ["Yours", "—", "Scan", "Scan Yours", "—"],
    ],
  });
  // Mint's last Scan on its way: nothing offered, nothing scanned.
  assert.deepEqual(
    screen({
      buckets: nothing,
      groups: (key) => ({ answered: false, reading: key !== "optimizable" }),
      status: { listed: false, reading: true },
    }),
    {
      title: "Free Disk",
      search: "Reading Mint's last Scan…",
      scan: ["Reading Mint's last Scan…", "Open Mint", "Reading Mint's last Scan…", "… reading"],
      buckets: [
        ["Optimizable", "—", "Scan", "Open Mint", "—"],
        ["Safe to clean", "…", "—", "Open Mint", "Reading Mint's last Scan…"],
        ["Yours", "…", "—", "Open Mint", "Reading Mint's last Scan…"],
      ],
    },
  );
  // Scanning: its share on the Scan row and over every bucket it fills; the last Scan's rows stay listed and can be
  // chosen, and nothing is freed until the new rows land.
  assert.deepEqual(
    screen({
      buckets: listed,
      groups: (key) => ({ scanning: key !== "optimizable" }),
      status: { listedAt: minutes(180), scanning: { line: "Scanning · 34%", share: 0.34 } },
      scanning: { safeToClean: 0.34, yours: 0.34, keep: 0.34 },
    }),
    {
      title: "Free Disk · Scanning · 34%",
      search: "Scanning · 34%",
      scan: ["Scanning · 34%", "Open Mint", "Scanning · 34%", "34% scanned"],
      buckets: [
        ["Optimizable", "—", "Scan", "Open Mint", "—"],
        ["Safe to clean", "17.2 GB", "2", "Choose Items…", SEE],
        ["Yours", "900 MB", "0", "Choose Items…", SEE],
        ["Keep", "6.0 GB", "2 stay", "Open Mint", SEE],
      ],
    },
  );
  // Finished: said in green over the Scan row and every bucket with rows, then its age from a minute on.
  const finished = screen({ buckets: listed, status: { listedAt: NOW - 5_000, finishedAt: NOW - 5_000 } });
  assert.deepEqual(finished.scan, [
    "Scan finished just now",
    "Scan Again",
    "Scan finished just now",
    "17.2 GB can come back",
  ]);
  assert.deepEqual(
    finished.buckets.map((row) => row[4]),
    ["—", "Scan finished just now", "Scan finished just now", "Scan finished just now"],
  );
  const later = NOW - FINISHED_MS - 1_000;
  assert.equal(
    screen({ buckets: listed, status: { listedAt: later, finishedAt: later } }).scan[0],
    "Last Scan 1 min ago",
  );
  // Cleaning: n of N on the Scan row and its bucket, its share in the title and over both panes; ↵ frees nothing.
  const run: Run = {
    key: "safeToClean",
    title: "Safe to clean",
    color: "#62A3FF",
    verb: "Deleting",
    done: 12,
    total: 45,
    bytes: 26_330_000_000,
    share: 0.27,
  };
  assert.deepEqual(screen({ buckets: listed, status: { listedAt: minutes(12) }, run }), {
    title: "Free Disk · Deleting 27%",
    search: "Deleting 26.3 GB · 12 of 45",
    scan: ["Deleting · 12 of 45", "Open Mint", "Deleting · 12 of 45 · 27%", "12 of 45 deleting"],
    buckets: [
      ["Optimizable", "—", "Scan", "Open Mint", "—"],
      ["Safe to clean", "17.2 GB", "12", "Open Mint", "Deleting · 12 of 45 · 27%"],
      ["Yours", "900 MB", "0", "Open Mint", "—"],
      ["Keep", "6.0 GB", "2 stay", "Open Mint", "—"],
    ],
  });
  // Cleaned: what came back on the Scan row and over its bucket; what is left stays listed; ↵ on the Scan row scans.
  const receipt = { bytes: 3_513_631_232, text: "freed" };
  assert.deepEqual(
    screen({
      buckets: listed,
      groups: (key) => (key === "safeToClean" ? { gone: new Set(["A", "B"]), receipt: true } : {}),
      status: { listedAt: minutes(12) },
      receipts: { safeToClean: receipt },
    }),
    {
      title: "Free Disk · 3.5 GB freed",
      search: "13.7 GB can come back · last Scan 12 min ago",
      scan: ["3.5 GB freed", "Scan Again", "—", "13.7 GB more can come back"],
      buckets: [
        ["Optimizable", "—", "Scan", "Scan Optimizable", "—"],
        ["Safe to clean", "13.7 GB", "0", "Choose Items…", "3.5 GB freed"],
        ["Yours", "900 MB", "0", "Choose Items…", "—"],
        ["Keep", "6.0 GB", "2 stay", "Open Mint", "—"],
      ],
    },
  );
  // Every row of a bucket gone: its row shows the receipt, and ↵ there scans again.
  assert.deepEqual(
    screen({
      buckets: listed,
      groups: (key) => (key === "safeToClean" ? { gone: new Set(["A", "B", "C"]), receipt: true } : {}),
      status: { listedAt: minutes(12) },
      receipts: { safeToClean: { bytes: 17_213_631_232, text: "freed" } },
    }).buckets[1],
    ["Safe to clean", "—", "−17.2 GB", "Scan Again", "—"],
  );
  // Optimizable's rows from Raycast's own look, after Mint has let them go: listed for the hour, ↵ looks first.
  const kept = bucketsOf(undefined, copies, true, undefined, true).find((bucket) => bucket.key === "optimizable")!;
  const [optimizable] = sectionsOf([group(kept)], "all", new Map());
  assert.equal(
    paneActions("optimizable", {
      section: optimizable,
      busy: false,
      lookOn: false,
      ownLook: false,
      needsLook: true,
    })[0].title,
    "Scan Optimizable",
  );
});

test("walk 9: Keep whose list is still on its way says so, never a part of its figure", () => {
  const keep = bucketsOf(withKeep, undefined, true, undefined, true).find((bucket) => bucket.key === "keep")!;
  assert.ok(keep.entries.length);
  const [waiting] = sectionsOf([{ ...group(keep), partial: true }], "all", new Map());
  assert.deepEqual([waiting.state, waiting.rows.length, waiting.bytes], ["reading", 0, 0]);
  const [listed] = sectionsOf([group(keep)], "all", new Map());
  assert.equal(listed.state, "rows");
});
