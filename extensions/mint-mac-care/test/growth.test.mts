// Show Disk Growth by bucket (DZG-965): the folder history read, the parts each bucket lists, and what the command
// says when a read fails. Every history here is made by the test; none is copied from a Mac.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { LINE_DAYS, readFolderHistory } from "../src/growth-history.ts";
import type { FolderHistory } from "../src/growth-history.ts";
import {
  GROWTH_ORDER,
  PARTS_KEPT,
  bucketSubtitle,
  canonicalSourceName,
  changeWords,
  growthModel,
  moreOf,
  patternOf,
  rowTitle,
  rowsFromLastScan,
  rowsFromSaved,
  windowWords,
} from "../src/growth-parts.ts";
import type { AtlasEntry, GrowthModel, Point, ScanRow } from "../src/growth-parts.ts";
import { growthNotice, loadGrowth } from "../src/growth-load.ts";
import type { GrowthSources } from "../src/growth-load.ts";

const HOME = "/Users/fixture";
const MB = 1_000_000;
const kib = (mb: number) => Math.round((mb * MB) / 1024);
const noon = (day: number) => Math.floor(new Date(2026, 10, 1 + day, 12).getTime() / 1000);
const dir = mkdtempSync(join(tmpdir(), "mint-growth-"));
let files = 0;
const write = (lines: Array<string | object>) => {
  const file = join(dir, `history-${(files += 1)}.jsonl`);
  writeFileSync(file, lines.map((line) => (typeof line === "string" ? line : JSON.stringify(line))).join("\n") + "\n");
  return file;
};

/**
 * One reading a day at noon for `days` days: each folder is `start` MB until day 2 and `end` MB on the last day, in a
 * straight line between (null: not there). Day 0 is a key line; the others hold what changed.
 */
function historyLines(units: Record<string, [number | null, number | null]>, days = 10): object[] {
  const value = (path: string, day: number) => {
    const [start, end] = units[path];
    if (day <= 2) return start;
    if (start === null && end === null) return null;
    const from = start ?? 0;
    const to = end ?? 0;
    const at = from + ((to - from) * (day - 2)) / (days - 1 - 2);
    return end === null && day === days - 1 ? null : at > 0 ? at : start === null ? null : at;
  };
  const lines: object[] = [];
  let before: Record<string, number> = {};
  for (let day = 0; day < days; day += 1) {
    const now: Record<string, number> = {};
    for (const path of Object.keys(units)) {
      const mb = value(path, day);
      if (mb !== null) now[path] = kib(mb);
    }
    const key = day === 0;
    const u: Record<string, number[]> = {};
    for (const [path, size] of Object.entries(now)) if (key || before[path] !== size) u[path] = [size, 1, 0, 0];
    const gone = key ? [] : Object.keys(before).filter((path) => now[path] === undefined);
    lines.push({ at: noon(day), ...(gone.length ? { gone } : {}), key, u });
    before = now;
  }
  return lines;
}

async function historyOf(lines: Array<string | object>): Promise<FolderHistory> {
  const read = await readFolderHistory(write(lines));
  assert.equal(read.status, "ok");
  return (read as { history: FolderHistory }).history;
}

const L = `${HOME}/Library`;
// Each parent is its folders and loose files that do not change, so what it grew beside its folders (a part of its own
// since review 12-03 C-F7) is nothing here.
const units: Record<string, [number | null, number | null]> = {
  [HOME]: [5000, 6660],
  [L]: [4000, 5560],
  [`${L}/Caches`]: [400, 900],
  [`${L}/Caches/AppX`]: [100, 300],
  [`${L}/Caches/Updater`]: [null, 300],
  [`${L}/Caches/Updater/u1`]: [null, 300],
  [`${L}/Caches/Updater/u1/New.app`]: [null, 300],
  [`${L}/Caches/Updater/u1/New.app/Contents`]: [null, 300],
  [`${L}/Application Support`]: [2000, 2900],
  [`${L}/Application Support/Claude Accounts`]: [1000, 1500],
  [`${L}/Application Support/Claude Accounts/conv`]: [500, 800],
  [`${L}/Application Support/Claude Accounts/profiles`]: [400, 600],
  [`${L}/Application Support/Big`]: [100, 500],
  [`${L}/Application Support/Big/inner`]: [50, 440],
  [`${L}/Logs`]: [300, 460],
  [`${L}/Logs/tool`]: [100, 260],
  [`${L}/Logs/tool/old`]: [40, 100],
  [`${HOME}/work`]: [200, 300],
  [`${HOME}/work/wt1`]: [null, 100],
};
const saved = {
  sections: [
    {
      id: "s",
      title: "Caches",
      items: [
        {
          id: "1",
          label: "AppX cache — rebuilt on its own",
          path: `${L}/Caches/AppX`,
          sizeBytes: 300 * MB,
          defaultSelected: true,
          tier: "recommended" as const,
          group: "rebuildable",
          chip: "Caches",
        },
        {
          id: "2",
          label: "Old logs",
          path: `${L}/Logs/tool/old`,
          sizeBytes: 100 * MB,
          defaultSelected: true,
          tier: "recommended" as const,
          group: "rebuildable",
          chip: "Logs",
        },
        {
          id: "3",
          label: "wt1 — Claude Code's worktree",
          path: `${HOME}/work/wt1`,
          sizeBytes: 100 * MB,
          defaultSelected: false,
          tier: "needs-review" as const,
          group: "clutter",
          chip: "Claude Code",
        },
      ],
    },
  ],
};
const atlas: AtlasEntry[] = [
  { label: "Big", path: `${L}/Application Support/Big`, bytes: 500 * MB },
  { label: "Updater", path: `${L}/Caches/Updater`, bytes: 300 * MB },
];

function partsOf(model: GrowthModel, key: string) {
  return model.buckets
    .find((bucket) => bucket.key === key)!
    .parts.map((part) => [part.title, Math.round((part.change ?? 0) / MB)]);
}

/**
 * 60 days, two readings a day (9:00 and 18:00), a key line every 30 readings, every line with a path of several-byte
 * characters and of a different length, so the reads' edges land everywhere.
 */
function sixtyDays(): object[] {
  const lines: object[] = [];
  for (let r = 0; r < 120; r += 1) {
    const at = Math.floor(new Date(2026, 9, 1 + Math.floor(r / 2), r % 2 ? 18 : 9).getTime() / 1000);
    const u: Record<string, number[]> = { [`${HOME}/a`]: [1000 + r, 1, 0, 0] };
    u[`${HOME}/文档/${"項".repeat(r % 23)}-${r % 5}`] = [r, 1, 0, 0];
    lines.push({ at, key: r % 30 === 0, u });
  }
  return lines;
}

test("the history is read one value a day, for the last 30 days, from the key line before them", async () => {
  // Newest day: Nov 29. The 30 days start Oct 31; the key line before them is reading 30 (Oct 16), so 90 are replayed.
  const history = await historyOf(sixtyDays());
  assert.equal(history.days.length, LINE_DAYS);
  assert.equal(history.readings, 90);
  assert.equal(history.days[0], new Date(2026, 9, 31).getTime());
  assert.equal(history.kib[0][history.paths.indexOf(`${HOME}/a`)], 1061, "the first day kept holds its last reading");
  assert.equal(history.kib.at(-1)![history.paths.indexOf(`${HOME}/a`)], 1119);
  assert.equal(history.skipped, 0);
});

test("wherever a read's edge falls, in a line, a character or the key token, the history read is the same", async () => {
  const file = write(sixtyDays());
  const reference = await readFolderHistory(file);
  assert.equal(reference.status, "ok");
  for (const chunkBytes of [64, 65, 66, 67, 71, 73, 97, 101, 128, 131, 199, 256, 509, 1000]) {
    assert.deepEqual(await readFolderHistory(file, { chunkBytes }), reference, `reads of ${chunkBytes} bytes`);
  }
});

test("gone takes a folder out, unmeasured keeps its last size, a key line holds what Mint read, a broken line is skipped", async () => {
  const history = await historyOf([
    { at: noon(0), key: true, u: { [`${HOME}/a`]: [100, 1, 0, 0], [`${HOME}/b`]: [200, 1, 0, 0] } },
    { at: noon(1), key: false, gone: [`${HOME}/b`], u: { [`${HOME}/a`]: [150, 1, 0, 0] } },
    '{"at": 1, "u": {broken',
    { at: noon(2), key: false, unmeasured: [`${HOME}/a`], u: {} },
    { at: noon(3), key: true, u: { [`${HOME}/c`]: [300, 1, 0, 0] } },
  ]);
  const value = (day: number, path: string) => history.kib[day][history.paths.indexOf(path)] ?? -1;
  assert.deepEqual([value(0, `${HOME}/a`), value(0, `${HOME}/b`)], [100, 200]);
  assert.deepEqual([value(1, `${HOME}/a`), value(1, `${HOME}/b`)], [150, -1]);
  // Mint could not read a: unknown, so it keeps the size it last read (review 12-03 C-F6), and the key line that
  // leaves it out does not make it gone; b, gone, stays out.
  assert.equal(value(2, `${HOME}/a`), 150);
  assert.deepEqual([value(3, `${HOME}/a`), value(3, `${HOME}/b`), value(3, `${HOME}/c`)], [150, -1, 300]);
  assert.equal(history.skipped, 1);
});

test("a line longer than a read, a path with characters of several bytes, and Mint's escaped slashes", async () => {
  const u: Record<string, number[]> = {};
  for (let i = 0; i < 25_000; i += 1) u[`${HOME}/文档/项目-${i}/数据`] = [i, 1, 0, 0];
  const swift = `{"at":${noon(1)},"key":false,"u":{"\\/Users\\/fixture\\/文档\\/项目-7\\/数据":[777,1,0,0]}}`;
  const history = await historyOf([{ at: noon(0), key: true, u }, swift]);
  assert.ok(Buffer.byteLength(JSON.stringify(u)) > 1 << 20, "the key line spans more than one read");
  assert.equal(history.paths.length, 25_000);
  assert.equal(history.kib.at(-1)![history.paths.indexOf(`${HOME}/文档/项目-7/数据`)], 777);
  assert.equal(history.kib.at(-1)![history.paths.indexOf(`${HOME}/文档/项目-24999/数据`)], 24_999);
});

test("each failed read has its answer: no file, an empty one, one that cannot be read", async () => {
  assert.deepEqual(await readFolderHistory(join(dir, "none.jsonl")), { status: "missing" });
  assert.deepEqual(await readFolderHistory(write([])), { status: "missing" });
  const folder = join(dir, "a-folder");
  mkdirSync(folder);
  assert.equal((await readFolderHistory(folder)).status, "unreadable");
});

test("each part is in the bucket of the Scan row that holds it; a folder rows hold in part is split", async () => {
  const history = await historyOf(historyLines(units));
  const rows = rowsFromSaved(saved);
  const { model } = growthModel({ history, rows, atlas, home: HOME, rowsFrom: "mint" });
  assert.deepEqual(
    model.buckets.map((bucket) => bucket.key),
    GROWTH_ORDER,
  );
  assert.deepEqual(GROWTH_ORDER, ["optimizable", "safeToClean", "yours", "keep"], "Free Disk's order");
  assert.deepEqual(partsOf(model, "optimizable"), []);
  assert.deepEqual(partsOf(model, "safeToClean"), [
    ["AppX cache", 200],
    ["Old logs", 60],
  ]);
  assert.deepEqual(partsOf(model, "yours"), [["wt1", 100]]);
  // Claude Accounts' growth is spread over two folders: it is the part, and they are what grew most. Big's is carried
  // by one folder, so that one is named. The updater's is inside an app: the app is named, never its Contents. The
  // log folder grew 160 MB, 60 of it in a Safe to clean row: the other 100 are Keep's.
  assert.deepEqual(partsOf(model, "keep"), [
    ["Claude Accounts", 500],
    ["inner", 390],
    ["New.app", 300],
    ["tool", 100],
  ]);
  const accounts = model.buckets[3].parts[0];
  assert.deepEqual(
    accounts.grewMost.map((item) => [item.title, Math.round(item.change / MB)]),
    [
      ["conv", 300],
      ["profiles", 200],
    ],
  );
  const tool = model.buckets[3].parts[3];
  assert.equal(Math.round((tool.points.at(-1)![1] ?? 0) / MB), 160, "its line is the folder less the row inside it");
  assert.equal(model.buckets[1].parts[0].about, "AppX cache — rebuilt on its own");
  assert.equal(model.buckets[1].parts[0].subtitle, "Caches");
  assert.equal(bucketSubtitle(model.buckets[1]), "+260 MB · 2 grew");
  assert.equal(bucketSubtitle(model.buckets[0]), "nothing grew");
  assert.equal(windowWords(model.windowStart, model.newestAt), "in 7 days");
});

test("each bucket lists every part that grew, largest growth first, up to 100; one row says how many more", async () => {
  const folders: Record<string, [number | null, number | null]> = {};
  let total = 0;
  for (let i = 0; i < 130; i += 1) {
    folders[`${HOME}/work/f-${i}`] = [100, 160 + i];
    total += 60 + i;
  }
  folders[HOME] = [20_000, 20_000 + total];
  folders[`${HOME}/work`] = [10_000, 10_000 + total];
  const history = await historyOf(historyLines(folders));
  const { model } = growthModel({ history, rows: [], atlas: [], home: HOME, rowsFrom: "file" });
  const keep = model.buckets.find((bucket) => bucket.key === "keep")!;
  assert.equal(keep.grew, 130);
  assert.equal(keep.parts.length, PARTS_KEPT);
  assert.deepEqual(
    keep.parts.slice(0, 3).map((part) => part.title),
    ["f-129", "f-128", "f-127"],
  );
  assert.equal(keep.parts.at(-1)!.title, "f-30");
  const more = moreOf(keep)!;
  assert.equal(more.count, 30);
  assert.equal(Math.round(more.change / MB), 30 * 60 + (29 * 30) / 2);
  // Four buckets this full still fit the one answer Raycast keeps (growth-store.ts, 2 MiB).
  assert.ok(
    Buffer.byteLength(JSON.stringify(model)) * 4 < 2 * 1024 * 1024,
    `${Buffer.byteLength(JSON.stringify(model))} B`,
  );
  // A bucket that lists every part has no such row.
  const part = (mb: number) => ({ change: mb * MB });
  assert.equal(
    moreOf({ change: 1500 * MB, grew: 5, parts: [part(500), part(400), part(300), part(200), part(100)] }),
    undefined,
  );
});

test("an app part by part: its folders in their buckets, the app itself by its size, and all of it", async () => {
  const G = `${L}/Application Support/Google`;
  const history = await historyOf(
    historyLines({
      [HOME]: [5000, 5700],
      [L]: [4000, 4700],
      [`${L}/Application Support`]: [2000, 2600],
      [G]: [1000, 1600],
      [`${G}/Chrome-headless`]: [200, 900],
      [`${G}/Chrome`]: [800, 700],
      [`${G}/Chrome/Default`]: [700, 610],
      [`${L}/Caches`]: [500, 600],
      [`${L}/Caches/Google`]: [300, 400],
      [`${L}/Caches/Google/Chrome`]: [300, 400],
    }),
  );
  const rows: ScanRow[] = [
    { path: `${L}/Caches/Google/Chrome`, bucket: "safeToClean", title: "Chrome cache", bytes: 400 * MB },
  ];
  const chrome: AtlasEntry[] = [
    { label: "Google Chrome", path: "/Applications/Google Chrome.app", bytes: 1500 * MB },
    { label: "Google", path: G, bytes: 1600 * MB },
    { label: "Google", path: `${L}/Caches/Google`, bytes: 400 * MB },
  ];
  const { model, index } = growthModel({ history, rows, atlas: chrome, home: HOME, rowsFrom: "mint" });
  assert.equal(index.appOf(`${G}/Chrome-headless`), "Google Chrome");
  assert.equal(index.appOf(`${L}/Application Support`), undefined);
  assert.deepEqual(partsOf(model, "keep"), [["Chrome-headless", 700]]);
  const owned = index.ownerParts("Google Chrome")!;
  assert.equal(owned.summary.title, "All of Google Chrome");
  assert.equal(Math.round((owned.summary.change ?? 0) / MB), 700, "every folder of it Mint records");
  assert.equal(Math.round(owned.summary.now / MB), 1600 + 400 + 1500);
  assert.deepEqual(
    owned.parts.map((part) => [part.bucket, part.title, part.change === null ? null : Math.round(part.change / MB)]),
    [
      ["safeToClean", "Chrome cache", 100],
      ["keep", "The app itself", null],
      ["keep", "Chrome-headless", 700],
      ["keep", "Default", -90],
    ],
  );
});

test("Mint's own owner names: an app's folders under other spellings are one app", () => {
  assert.equal(canonicalSourceName("Google", "/Users/x/Library/Application Support/Google"), "Google Chrome");
  assert.equal(canonicalSourceName("", "/Users/x/.claude"), "Claude");
  assert.equal(canonicalSourceName("com.openai.codex", "/Users/x/Library/Caches/com.openai.codex"), "Codex");
  assert.equal(canonicalSourceName("", "/Users/x/Library/Containers/com.example.Docker"), "Docker");
  assert.equal(canonicalSourceName("Mint QA", "/Users/x/Library/Application Support/Mint QA"), "Mint QA");
});

test("without Mint's answer, last-scan.json's kinds give the buckets, and a row's name is its label's first part", () => {
  const read = rowsFromLastScan({
    savedAt: "2026-11-23T16:12:47Z",
    result: {
      items: [
        { path: "/a", label: "Chrome cache — rebuilt", category: "app-caches", sizeBytes: 5 },
        { path: "/b", label: "Big video", category: "large-files", sizeBytes: 6 },
        { path: "/c", label: "Tools", category: "large-tools", sizeBytes: 7 },
        { path: "relative", label: "x", category: "junk", sizeBytes: 1 },
      ],
    },
  })!;
  assert.deepEqual(
    read.rows.map((row) => [row.path, row.bucket]),
    [
      ["/a", "safeToClean"],
      ["/b", "yours"],
    ],
  );
  assert.equal(read.savedAt, Date.parse("2026-11-23T16:12:47Z"));
  assert.equal(rowsFromLastScan({ result: {} }), undefined);
  assert.equal(rowTitle("Chrome cache — rebuilt"), "Chrome cache");
});

test("a part's pattern, from one value a day", () => {
  const day = (d: number) => new Date(2026, 10, 1 + d, 12).getTime();
  const line = (values: Array<number | null>): Point[] => values.map((mb, d) => [day(d), mb === null ? null : mb * MB]);
  assert.equal(patternOf(line([100, 100, 200, 300, 400, 500, 600, 700, 800]), 1), "Grows steadily");
  assert.equal(patternOf(line([100, 100, 100, 100, 900, 900, 910, 910, 910]), 1), "Jumped on Nov 5");
  assert.equal(patternOf(line([500, 100, 400, 100, 400, 100, 400, 500, 600]), 1), "Comes back after each clean");
  assert.equal(patternOf(line([null, null, 300, 600, 900, 900, 900, 900, 900]), 1)?.startsWith("Grows"), true);
  assert.equal(patternOf(line([100, 100, 100]), 1), "About the same");
  assert.equal(changeWords(30 * MB, day(0), day(7)), "about the same in 7 days");
  assert.equal(changeWords(918 * MB, day(0), day(3)), "+918 MB since Nov 1");
});

// The reads, in order, and the answer when one fails.
function sources(over: Partial<GrowthSources>, lines = historyLines(units)): GrowthSources {
  const file = write(lines);
  return {
    history: () => readFolderHistory(file),
    savedRows: async () => rowsFromSaved(saved),
    fileRows: async () => undefined,
    atlas: async () => atlas,
    home: HOME,
    ...over,
  };
}

test("each read that fails has its line: no history, a history that cannot be read, no Scan", async () => {
  assert.deepEqual(await loadGrowth(sources({ history: async () => ({ status: "missing" }) })), {
    status: "noHistory",
  });
  assert.deepEqual(await loadGrowth(sources({ history: async () => ({ status: "unreadable", message: "EACCES" }) })), {
    status: "historyUnreadable",
    message: "EACCES",
  });
  const noScan = await loadGrowth(sources({ savedRows: async () => undefined, fileRows: async () => undefined }));
  assert.deepEqual(noScan, { status: "noScan" });
  for (const load of [
    { status: "noHistory" },
    { status: "noScan" },
    { status: "historyUnreadable", message: "EACCES" },
  ] as const) {
    const notice = growthNotice(load);
    assert.ok(notice.title && notice.description.includes("Below: what grew, by app."), load.status);
    assert.ok(!/1\.2\.6/.test(notice.title + notice.description));
  }
  assert.match(growthNotice({ status: "noScan" }).description, /Scan once in Free Disk/);
  // The reason stays out of the words (G17, 12-03): it is for us.
  assert.equal(
    growthNotice({ status: "historyUnreadable", message: "EACCES" }).description,
    "Try again in a moment. Below: what grew, by app.",
  );
});

test("when Mint does not answer, the Scan's file gives the buckets; without Mint's disk map there are no owners", async () => {
  const fileRows: ScanRow[] = [{ path: `${L}/Caches/AppX`, bucket: "safeToClean", title: "AppX", bytes: 0 }];
  const fromFile = await loadGrowth(
    sources({
      savedRows: async () => Promise.reject(new Error("Mint did not answer")),
      fileRows: async () => fileRows,
    }),
  );
  assert.equal(fromFile.status, "ok");
  assert.equal(fromFile.status === "ok" && fromFile.model.rowsFrom, "file");
  const noAtlas = await loadGrowth(sources({ atlas: async () => Promise.reject(new Error("ENOENT")) }));
  assert.equal(noAtlas.status, "ok");
  if (noAtlas.status === "ok") {
    assert.equal(noAtlas.index.appOf(`${L}/Application Support/Big/inner`), undefined);
    assert.equal(noAtlas.index.ownerParts("Big"), undefined);
  }
});
