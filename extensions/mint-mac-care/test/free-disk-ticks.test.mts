// The person's ticks across Scans (review 12-03 C-F1). Mint gives every row a new id at each Scan
// (`DeclutterItem.id = UUID()`), so a tick kept by row id was lost when a new Scan landed: a Safe to clean row the
// person had left out came back ticked, and the next ↵ deleted it permanently. Each test calls what the command
// decides (`sectionsOf`, `cleanPlan`, `planQuestion`).
import assert from "node:assert/strict";
import test from "node:test";
import {
  chooseSection,
  cleanPlan,
  createFeed,
  planQuestion,
  sectionsOf,
  tickAll,
  toggleTick,
  type GroupInput,
  type Section,
  type Ticks,
} from "../src/free-disk-list.ts";
import { bucketsOf, type DiskScan } from "../src/mint-panes.ts";

type Item = DiskScan["sections"][number]["items"][number];
const row = (id: string, label: string, path: string, size: number, group = "rebuildable"): Item =>
  ({
    id,
    label,
    path,
    sizeBytes: size,
    defaultSelected: true,
    tier: group === "rebuildable" ? "recommended" : "needs-review",
    group,
    chip: "Developer junk",
  }) as Item;
const scanOf = (session: string, items: Item[]): DiskScan => ({
  sessionID: session,
  sections: [{ id: "d", title: "D", items }],
});
const groups = (scan: DiskScan): GroupInput[] =>
  bucketsOf(scan, undefined, true, undefined, true).map((bucket) => ({
    bucket,
    gone: new Set<string>(),
    reading: false,
    scanning: false,
    answered: true,
    receipt: false,
  }));

const CACHE = "/Users/y/.cache/a";
const WORKTREE = "/Users/y/github/Reso2-wt";
// Mint's last Scan, then the same two paths as a fresh Scan answers them: new ids.
const saved = scanOf("SAVED", [row("OLD-1", "cache", CACHE, 1e9), row("OLD-2", "worktree Reso2", WORKTREE, 5e9)]);
const rescanned = scanOf("SCAN", [row("NEW-1", "cache", CACHE, 1e9), row("NEW-2", "worktree Reso2", WORKTREE, 5e9)]);

test("a Safe to clean row the person left out stays out when a new Scan of the same path lands", () => {
  const before = sectionsOf(groups(saved), "all", new Map());
  const safe = before.find((section) => section.key === "safeToClean")!;
  const ticks = toggleTick("safeToClean", safe.rows.find((r) => r.entry.path === WORKTREE)!.entry, new Map());
  assert.deepEqual(
    cleanPlan(sectionsOf(groups(saved), "all", ticks))[0].entries.map((entry) => entry.path),
    [CACHE],
  );
  const after = cleanPlan(sectionsOf(groups(rescanned), "all", ticks));
  assert.deepEqual(
    after[0].entries.map((entry) => entry.path),
    [CACHE],
  );
  assert.equal(planQuestion(after)?.title, "Delete 1.0 GB permanently?");
});

test("a Yours row the person chose stays chosen when a new Scan of the same path lands", () => {
  const download = "/Users/y/Downloads/Setup.dmg";
  const first = scanOf("S1", [row("OLD-Y", "Setup", download, 2e9, "clutter")]);
  const second = scanOf("S2", [row("NEW-Y", "Setup", download, 2e9, "clutter")]);
  const yours = sectionsOf(groups(first), "all", new Map()).find((section) => section.key === "yours")!;
  const ticks = toggleTick("yours", yours.rows[0].entry, new Map());
  const plan = cleanPlan(sectionsOf(groups(second), "all", ticks));
  assert.deepEqual(
    plan.map((part) => [part.how, part.entries.map((entry) => entry.id)]),
    [["trash", ["NEW-Y"]]],
  );
});

test("a row that moves from Yours to Safe to clean is never carried in ticked", () => {
  const file = "/Users/y/Library/Caches/big.bin";
  // The person ticks it in Yours, for the Trash.
  const asYours = scanOf("S1", [row("Y1", "big", file, 3e9, "clutter")]);
  const yours = sectionsOf(groups(asYours), "all", new Map()).find((section) => section.key === "yours")!;
  const ticks = toggleTick("yours", yours.rows[0].entry, new Map());
  // The next answer lists it in Safe to clean, where ↵ deletes permanently.
  const asSafe = scanOf("S2", [row("S1", "big", file, 3e9, "rebuildable")]);
  const safe = sectionsOf(groups(asSafe), "all", ticks).find((section) => section.key === "safeToClean")!;
  assert.deepEqual(
    safe.rows.map((r) => [r.entry.id, r.ticked]),
    [["S1", false]],
  );
  assert.deepEqual(cleanPlan(sectionsOf(groups(asSafe), "all", ticks)), []);
  // A tick given there is its own.
  const chosen = toggleTick("safeToClean", safe.rows[0].entry, ticks);
  assert.deepEqual(
    cleanPlan(sectionsOf(groups(asSafe), "all", chosen)).map((part) => part.how),
    ["clean"],
  );
});

test("a row that changes bucket keeps no tick from its old bucket", () => {
  const folder = "/Users/y/old-project/build";
  // Left out in Safe to clean, then listed in Yours, then back in Safe to clean: in Yours it starts as Yours does.
  const asSafe = scanOf("S1", [row("A", "build", folder, 1e9, "rebuildable")]);
  const safe = sectionsOf(groups(asSafe), "all", new Map()).find((section) => section.key === "safeToClean")!;
  const ticks = toggleTick("safeToClean", safe.rows[0].entry, new Map());
  const asYours = scanOf("S2", [row("B", "build", folder, 1e9, "clutter")]);
  const yours = sectionsOf(groups(asYours), "all", ticks).find((section) => section.key === "yours")!;
  assert.equal(yours.rows[0].ticked, false);
});

test("ticks hold one entry per path chosen about, however many Scans land (10 times Yours' 987 rows)", () => {
  const ROWS = 9_870;
  const scan = (session: string, prefix: string) =>
    scanOf(
      session,
      Array.from({ length: ROWS }, (_, index) =>
        row(`${prefix}-${index}`, `file ${index}`, `/Users/y/f/${index}`, 1e6, "clutter"),
      ),
    );
  let ticks: Ticks = new Map();
  for (const [session, prefix] of [
    ["S1", "A"],
    ["S2", "B"],
    ["S3", "C"],
  ]) {
    const yours = sectionsOf(groups(scan(session, prefix)), "all", ticks).find((section) => section.key === "yours")!;
    // Each Scan: ⌘⇧T chooses all of Yours, and every row of the new Scan is chosen.
    ticks = tickAll(
      "yours",
      yours.rows.map((r) => r.entry),
      true,
      ticks,
    );
    assert.equal(sectionsOf(groups(scan(session, prefix)), "all", ticks).find((s) => s.key === "yours")!.ticked, ROWS);
  }
  assert.equal(ticks.size, ROWS);
});

test("Choose Items lists what Free Disk lists now and ticks Free Disk's current ticks (a Scan lands while it is open)", () => {
  // Free Disk writes its sections after each render; Choose Items, pushed on Safe to clean, reads them.
  let parentTicks: Ticks = new Map();
  const feed = createFeed<Section[]>([]);
  const render = (scan: DiskScan) => feed.set(sectionsOf(groups(scan), "all", parentTicks));
  const onChange = (update: (current: Ticks) => Ticks) => {
    parentTicks = update(parentTicks);
  };
  render(saved);
  const pushed = feed.get().find((section) => section.key === "safeToClean")!;
  let redraws = 0;
  const stop = feed.subscribe(() => redraws++);
  // ↵ in Choose Items leaves out the worktree; Free Disk draws again.
  const shown = () => chooseSection(feed.get(), pushed);
  const worktree = shown().rows.find((r) => r.entry.path === WORKTREE)!.entry;
  onChange((current) => toggleTick(pushed.key, worktree, current));
  render(saved);
  assert.deepEqual(
    shown().rows.map((r) => [r.entry.id, r.ticked]),
    [
      ["OLD-2", false],
      ["OLD-1", true],
    ],
  );
  // The new Scan lands: Choose Items lists its rows, with the person's choice kept.
  render(rescanned);
  assert.deepEqual(
    shown().rows.map((r) => [r.entry.id, r.ticked]),
    [
      ["NEW-2", false],
      ["NEW-1", true],
    ],
  );
  // ↵ on the cache row of the new Scan, then on the worktree again: each starts from Free Disk's current ticks.
  onChange((current) => toggleTick(pushed.key, shown().rows[1].entry, current));
  onChange((current) => toggleTick(pushed.key, shown().rows[0].entry, current));
  render(rescanned);
  assert.deepEqual(
    shown().rows.map((r) => r.ticked),
    [true, false],
  );
  assert.equal(redraws, 3);
  // A bucket Free Disk no longer lists shows no rows; a closed Choose Items hears nothing.
  feed.set([]);
  assert.deepEqual([shown().rows, shown().ticked], [[], 0]);
  stop();
  render(saved);
  assert.equal(redraws, 4);
});
