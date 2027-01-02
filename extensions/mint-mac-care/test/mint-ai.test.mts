import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { diskOverview, growthOverview, memoryOverview, readStatus, readyMintCLI } from "../src/mint-ai.ts";
import type { MemoryScan } from "../src/mint-panes.ts";

// The fake CLIs here are unsigned scripts: the signature check is the surface's own test, not these.
const trusted = async () => true;

const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("the disk answer is the menu bar's: used and free now, the four groups of the last Scan", () => {
  const answer = diskOverview({
    volume: { totalBytes: 494_384_795_648, freeBytes: 40_031_913_997 },
    groups: {
      optimizableBytes: 6_200_000_000,
      safeToCleanBytes: 18_400_000_000,
      yoursBytes: 26_956_733_960,
      keepBytes: 402_800_000_000,
      scannedAt: "2026-10-04T22:42:00Z",
    },
  });
  assert.equal(answer.disk?.used, "454.35 GB");
  assert.equal(answer.disk?.free, "40.03 GB");
  assert.deepEqual(
    answer.groups.map((group) => [group.name, group.size]),
    [
      ["Optimizable", "6.2 GB"],
      ["Safe to clean", "18.4 GB"],
      ["Yours", "26.96 GB"],
      ["Keep", "402.8 GB"],
    ],
  );
  assert.equal(answer.lastScan, "2026-10-04T22:42:00Z");
});

test("an older CLI without groups answers from the file Mint saved after its Scan, its GB read as GiB", () => {
  const answer = diskOverview({ disk: { totalGB: 460.43, freeGB: 37.28 } }, { optimizableBytes: 1_000_000_000 });
  assert.equal(answer.groups[0].size, "1 GB");
  assert.equal(answer.disk?.total, "494.38 GB");
  assert.equal(answer.disk?.used, "454.35 GB");
});

test("a full disk's 0 bytes free is still a size", () => {
  assert.equal(diskOverview({ disk: { totalGB: 460.43, freeGB: 0 } }).disk?.free, "0 B");
  assert.equal(diskOverview({ volume: { totalBytes: 494_384_795_648, freeBytes: 0 } }).disk?.used, "494.38 GB");
});

test("a failed status read says Mint did not answer, never that it has not scanned", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mint-ai-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = join(dir, "mint-cli");
  writeFileSync(cli, "#!/bin/sh\necho 'database is locked' >&2\nexit 1\n");
  chmodSync(cli, 0o755);
  await assert.rejects(readStatus(cli, trusted), /Mint did not report the disk \(database is locked\)/);
});

for (const exitCode of [0, 1]) {
  test(`a valid status envelope with a Mint error rejects, even with exit ${exitCode}`, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "mint-ai-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const cli = join(dir, "mint-cli");
    writeFileSync(
      cli,
      `#!/bin/sh\necho '{"schemaVersion":2,"capability":"status.v1","error":"database is locked"}'\nexit ${exitCode}\n`,
    );
    chmodSync(cli, 0o755);
    await assert.rejects(readStatus(cli, trusted), /Mint did not report the disk \(database is locked\)/);
  });
}

test("a failed process rejects even when stdout contains valid disk figures", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mint-ai-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = join(dir, "mint-cli");
  writeFileSync(
    cli,
    '#!/bin/sh\necho \'{"schemaVersion":2,"capability":"status.v1","volume":{"totalBytes":100,"freeBytes":0}}\'\necho \'status incomplete\' >&2\nexit 1\n',
  );
  chmodSync(cli, 0o755);
  await assert.rejects(readStatus(cli, trusted), /status incomplete/);
});

test("a successful status read preserves zero free space and allows diagnostic stderr", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mint-ai-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = join(dir, "mint-cli");
  writeFileSync(
    cli,
    '#!/bin/sh\necho \'{"schemaVersion":2,"capability":"status.v1","volume":{"totalBytes":100,"freeBytes":0}}\'\necho \'diagnostic note\' >&2\n',
  );
  chmodSync(cli, 0o755);
  assert.equal(diskOverview(await readStatus(cli, trusted)).disk?.free, "0 B");
});

test("unverified, missing and incompatible Mint give different actionable advice", () => {
  assert.throws(() => readyMintCLI({ status: "untrusted" }), /signature could not be verified/);
  assert.throws(() => readyMintCLI({ status: "not-found" }), /Mac App Store and Setapp editions do not include it/);
  assert.throws(() => readyMintCLI({ status: "incompatible" }), /press ↵: Raycast updates Mint/);
  // A signature macOS did not finish checking is not "unsigned" (codesign took 13 to 37 s in a loaded VM, 2026-11-11).
  assert.throws(() => readyMintCLI({ status: "slow" }), /Your Mac is busy right now\. Try again in a moment\./);
  assert.equal(
    readyMintCLI({ status: "ready", path: "/signed/mint-cli", version: { appVersion: "1.0.95" } }),
    "/signed/mint-cli",
  );
});

test("a Mac Mint never scanned says so instead of reporting empty groups", () => {
  const answer = diskOverview(undefined, undefined);
  assert.equal(answer.groups.length, 0);
  assert.equal(answer.disk, undefined);
  assert.match(answer.note, /has not scanned/);
});

test("memory piles are sized by what quitting gives back, never above what is in use", () => {
  const app = (id: string, bytes: number, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    bytes,
    processCount: 1,
    selectable: true,
    advanced: false,
    needsReview: false,
    defaultSelected: false,
    ...extra,
  });
  const scan: MemoryScan = {
    sessionID: "s",
    detailsUnavailable: false,
    usedBytes: 4_000_000_000,
    totalBytes: 16_000_000_000,
    items: [
      app("Chrome", 3_000_000_000, { defaultSelected: true }),
      app("Xcode", 3_000_000_000),
      app("macOS", 1, { selectable: false }),
    ],
  };
  const answer = memoryOverview(scan);
  assert.equal(answer.used, "4 GB");
  assert.deepEqual(
    answer.piles.map((pile) => [pile.name, pile.size, pile.apps.map((a) => a.name)]),
    [
      ["Idle", "2 GB", ["Chrome"]],
      ["In use", "2 GB", ["Xcode"]],
    ],
  );
});

test("growth needs two maps, and states only what grew", () => {
  assert.equal(growthOverview([{ date: "2026-10-05T00:00:00Z" }]).grew?.length, 0);
  const answer = growthOverview([
    {
      date: "2026-09-28T00:00:00Z",
      usedBytes: 400e9,
      sources: { huggingface: 1.2e9, Mint: 900e6 },
      categories: { developer: 100e9 },
    },
    {
      date: "2026-10-05T00:00:00Z",
      usedBytes: 421e9,
      sources: { huggingface: 5.8e9, Mint: 880e6, fresh: 2e9 },
      categories: { developer: 112e9 },
    },
  ]);
  assert.equal(answer.usedChange, "+21 GB");
  assert.deepEqual(
    answer.grewByAppOrFolder?.map((row) => [row.name, row.grewBy]),
    [["huggingface", "4.6 GB"]],
  );
  assert.deepEqual(
    answer.grewByCategory?.map((row) => [row.name, row.grewBy]),
    [["Developer", "12 GB"]],
  );
});

// Review 12-03 C-F8: Raycast AI answered "this week" from a disk-map history that stopped on Nov 20, while Show Disk
// Growth read the folder history of Dec 2. It now reads what the command reads, and says how old an old answer is.
const atlasLines = [
  { date: "2026-11-13T20:37:19Z", usedBytes: 400e9, sources: { huggingface: 1.2e9 } },
  { date: "2026-11-20T20:37:19Z", usedBytes: 410e9, sources: { huggingface: 5.8e9 } },
];

test("an answer from records more than two days old says how old they are (review 12-03 C-F8)", () => {
  const answer = growthOverview(atlasLines, 7, 8, Date.parse("2026-12-03T09:00:00Z")) as Record<string, unknown>;
  assert.equal(answer.stale, true);
  assert.equal(answer.newestReading, "2026-11-20T20:37:19.000Z");
  assert.match(String(answer.note), /Mint's newest record is from Nov 20, 12 days ago: say how old it is\./);
  const fresh = growthOverview(atlasLines, 7, 8, Date.parse("2026-11-21T09:00:00Z")) as Record<string, unknown>;
  assert.equal(fresh.stale, undefined);
  assert.doesNotMatch(String(fresh.note), /newest record/);
});

test("Raycast AI reads what Show Disk Growth reads: the folder history, in the groups of the last Scan (review 12-03 C-F8)", async (t) => {
  const mod = (await import("../src/mint-ai.ts")) as Record<string, unknown>;
  assert.equal(typeof mod.readDiskGrowth, "function", "readDiskGrowth");
  const readDiskGrowth = mod.readDiskGrowth as (
    cli: string,
    days: number,
    options: { support: string; home: string; now: number; savedRows?: () => Promise<undefined> },
  ) => Promise<Record<string, unknown>>;
  const support = mkdtempSync(join(tmpdir(), "mint-ai-growth-"));
  t.after(() => rmSync(support, { recursive: true, force: true }));
  const home = "/Users/fixture";
  const cache = `${home}/Library/Caches/AppX`;
  const at = (date: string) => Math.floor(Date.parse(date) / 1000);
  const line = (date: string, mb: number, key: boolean) =>
    JSON.stringify({
      at: at(date),
      key,
      u: {
        [home]: [Math.round((5_000 + mb) * 976.5625), 1, 0, 0],
        [`${home}/Library`]: [Math.round((4_000 + mb) * 976.5625), 1, 0, 0],
        [`${home}/Library/Caches`]: [Math.round(mb * 976.5625), 1, 0, 0],
        [cache]: [Math.round(mb * 976.5625), 1, 0, 0],
      },
    });
  writeFileSync(
    join(support, "folder-shape-history.jsonl"),
    [line("2026-11-24T12:00:00Z", 100, true), line("2026-12-02T12:00:00Z", 1_300, false)].join("\n") + "\n",
  );
  writeFileSync(
    join(support, "volume-atlas-history.jsonl"),
    atlasLines.map((l) => JSON.stringify(l)).join("\n") + "\n",
  );
  writeFileSync(
    join(support, "last-scan.json"),
    JSON.stringify({
      result: { items: [{ path: cache, label: "AppX cache", category: "app-caches", sizeBytes: 1.3e9 }] },
    }),
  );
  const now = Date.parse("2026-12-03T09:00:00Z");
  // Mint does not answer: the Scan's file gives the groups, as in the command.
  const answer = await readDiskGrowth("/nonexistent/mint-cli", 7, {
    support,
    home,
    now,
    savedRows: async () => undefined,
  });
  assert.equal(answer.to, "2026-12-02T12:00:00.000Z", "the folder history's newest reading, not the disk map's Nov 20");
  assert.equal(answer.stale, undefined);
  assert.deepEqual(answer.grewByCategory, [
    { name: "Safe to clean", parts: 1, grewBy: "1.2 GB", grewByBytes: 1_200_000_000 },
  ]);
  assert.deepEqual(
    (answer.grewByAppOrFolder as Array<Record<string, unknown>>).map((part) => [part.name, part.group, part.grewBy]),
    [["AppX cache", "Safe to clean", "1.2 GB"]],
  );
  // No folder history: the disk-map history, as the command's view by app, said with its age.
  rmSync(join(support, "folder-shape-history.jsonl"));
  const byApp = await readDiskGrowth("/nonexistent/mint-cli", 7, {
    support,
    home,
    now,
    savedRows: async () => undefined,
  });
  assert.equal(byApp.to, "2026-11-20T20:37:19Z");
  assert.equal(byApp.stale, true);
  // A folder history that cannot be read is said as such, and the disk-map answer follows.
  mkdirSync(join(support, "folder-shape-history.jsonl"));
  const unreadable = await readDiskGrowth("/nonexistent/mint-cli", 7, {
    support,
    home,
    now,
    savedRows: async () => undefined,
  });
  assert.equal(unreadable.to, "2026-11-20T20:37:19Z");
});

test("every AI tool has its entry point, and every eval calls a tool that exists", () => {
  const names = manifest.tools.map((tool: { name: string }) => tool.name);
  for (const name of names) {
    assert.ok(existsSync(new URL(`../src/tools/${name}.ts`, import.meta.url)), `src/tools/${name}.ts`);
  }
  for (const evaluation of manifest.ai.evals) {
    assert.match(evaluation.input, /^@mint /);
    for (const expected of evaluation.expected ?? []) assert.ok(names.includes(expected.callsTool), expected.callsTool);
  }
});

test("keywords fit the Store's limits: at most 12 a list, 25 characters each, no repeats", () => {
  const lists = [
    manifest.keywords,
    ...manifest.commands.map((command: { keywords?: string[] }) => command.keywords ?? []),
  ];
  for (const list of lists) {
    assert.ok(list.length <= 12);
    assert.equal(new Set(list).size, list.length);
    for (const keyword of list) assert.ok(keyword.length <= 25 && !/[,\r\n\t]/.test(keyword), keyword);
  }
});

// Store search, 2026-12-19 (`marketing/raycast/store_search_rank.py`): Mint ranked 9th for "cleaner", 17th for
// "cache", 7th for "uninstall", 9th for "xcode" and "claude code", and not at all for "docker", so those words are
// keywords of the extension itself. Every word the listing in raycast/extensions #35571 had stays in some list, so
// no search it already wins ("disk cleanup", "system data", "junk": 1st) is lost.
// 2026-12-20, after #35571 went live (`2026-12-20-store-search-after-update.md`): the extension's own 12 weigh most.
// "ai agents" fell 3rd → 10th and "codex" 9th → 17th once they left the 12, so they are back in it. "system data"
// and "node_modules" make room: Free Disk keeps both, and "system data" was 1st from command keywords alone.
// 2026-12-22: "derived data" and "build cache" (3rd each until #35571) had left every list and stopped finding Mint;
// a command's own keywords had been enough for both, so they are Free Disk's again, with "cursor" and "clean up".
// The words that made room ("cleaner", "cache", "disk cleanup") are still the extension's or Get Back Space's.
// 2026-12-30: the swap Yukun approved on 12-26 (`2026-12-26-search-words-plan.md`): docker, xcode and cleaner leave the
// 12 for storage, cleanup and "clean up" (6th today without a slot, so not "clear cache"). docker and xcode stay below.
// 2026-12-30: Get Back Space deletes nothing any more, so the words for cleaning caches are Free Disk's (Yukun: "移过去").
// "worktrees" and "cursor" made room (AI Agents has both), with "system data" (Show Disk Growth), "duplicates" and
// "optimize storage" (Get Back Space).
test("keywords: the searches people make, and none the listing already wins is lost", () => {
  const all = [
    manifest.keywords,
    ...manifest.commands.map((command: { keywords?: string[] }) => command.keywords ?? []),
  ]
    .flat()
    .map((keyword: string) => keyword.toLowerCase());
  for (const wanted of [
    "mac cleaner",
    "clean up",
    "cache",
    "uninstall",
    "cleanup",
    "storage",
    "claude code",
    "ai agents",
    "codex",
  ])
    assert.ok(manifest.keywords.includes(wanted), wanted);
  assert.match(manifest.description, /\bagents\b/i);
  // 2026-12-31: "Disk" and "Memory" left the title, so the description keeps both words.
  for (const word of [/\bdisk\b/i, /\bmemory\b/i]) assert.match(manifest.description, word);
  // Raycast's review rules: a Store description is about 50 to 155 characters (Greptile on #35624: 164 was too long).
  assert.ok(
    manifest.description.length >= 50 && manifest.description.length <= 155,
    `${manifest.description.length} characters`,
  );
  for (const kept of [
    "mac cleaner",
    "disk cleanup",
    "cache cleaner",
    "storage optimizer",
    "system data",
    "uninstaller",
    "junk",
    "xcode",
    "docker",
    "node_modules",
    "worktrees",
    "ai agents",
    "derived data",
    "build cache",
    "cursor",
    "clean up",
    "large files",
  ])
    assert.ok(all.includes(kept), kept);
  for (const name of ["cleanmymac", "appcleaner", "daisydisk"]) assert.ok(!all.includes(name), name);
});

test("keywords: a full disk finds Get Back Space and a freezing Mac finds Free Memory (Yukun, 2026-12-31)", () => {
  const wordsOf = (name: string): string[] =>
    manifest.commands.find((command: { name: string }) => command.name === name).keywords;
  for (const word of ["disk full", "storage full", "startup disk full", "free up space"])
    assert.ok(wordsOf("mint-get-back-space").includes(word), word);
  assert.ok(wordsOf("mint-memory").includes("mac freezing"));
});

test("keywords: a search for cleaning caches opens Free Disk, which cleans them, never Get Back Space", () => {
  const wordsOf = (name: string): string[] =>
    manifest.commands.find((command: { name: string }) => command.name === name).keywords;
  for (const word of ["cache cleaner", "caches", "junk", "safe to clean", "quick clean"]) {
    assert.ok(wordsOf("mint-scan").includes(word), word);
    assert.ok(!wordsOf("mint-get-back-space").includes(word), word);
  }
  // What left Free Disk to make room is still a word of the command that answers it.
  for (const [word, command] of [
    ["worktrees", "mint-agents"],
    ["cursor", "mint-agents"],
    ["system data", "mint-why"],
    ["duplicates", "mint-get-back-space"],
    ["optimize storage", "mint-get-back-space"],
  ])
    assert.ok(wordsOf(command).includes(word), word);
});
