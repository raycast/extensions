// Free Disk by source (Yukun, 2026-12-30: "具体到它的 Codex 或者是某一个编程工具能拿回多少空间…有没有进一步的 granularity 让他选择
// optimize？"). Each test calls what the command lists, titles and draws; the sources always add up to their bucket.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { lstatSync, mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { chooseSection, cleanPlan, sectionsOf, tickAll, type Section, type Ticks } from "../src/free-disk-list.ts";
import {
  fieldUnit,
  figureMarkdown,
  figurePicture,
  figureRows,
  nowBytes,
  parseConversations,
  parseSizesNow,
  rowActions,
  sourceRow,
  whatItIs,
} from "../src/free-disk-figures.ts";
import { leftRow, paneActions } from "../src/free-disk-panes.ts";
import { addSizes } from "../src/free-disk-read.ts";
import { partsOfSource, rowID, sameOwner, sourceSections } from "../src/free-disk-sources.ts";
import { dotsPath, sunflower } from "../src/mint-dots.ts";
import { bucketsOf, type DiskItem, type OptimizeScan } from "../src/mint-panes.ts";
import { textWidth } from "../src/mint-visuals.ts";

const H = homedir();
const GB = 1e9;
const file = (path: string, gb: number, kind: "compression" | "copy" = "compression") => ({
  id: path,
  path: `${H}/${path}`,
  estimatedSavingBytes: gb * GB,
  kind,
  reason: "Idle file",
  ...(kind === "copy" ? { keeper: `${H}/${path}.keeper` } : {}),
});
const COPIES = {
  sessionID: "COPIES",
  includesCompressions: true,
  items: [
    file(".codex/archived_sessions/a.jsonl", 2.4),
    file(".codex/sessions/2026/b.jsonl", 1.2),
    file(".codex/log/c.log", 0.4),
    file(".codex/generated_images/d.png", 0.3),
    file("Movies/clip.mov", 3, "copy"),
    file("Documents/report.key", 1.9),
    file("Library/Application Support/Cursor/User/x.vscdb", 1.9),
    file(".claude/projects/p/e.jsonl", 1.6),
    file("Library/Application Support/Slack/f.db", 4.5),
  ],
} as unknown as OptimizeScan;
const row = (path: string, label: string, gb: number, group = "rebuildable"): DiskItem => ({
  id: `D:${path}`,
  label,
  path: path.startsWith("/") ? path : `${H}/${path}`,
  sizeBytes: gb * GB,
  defaultSelected: group === "rebuildable",
  tier: group === "rebuildable" ? "recommended" : "needs-review",
  group,
  chip: group === "rebuildable" ? "Caches" : "Worktrees",
});
const DISK = {
  sessionID: "DISK",
  sections: [
    {
      id: "a",
      title: "Caches",
      items: [
        row("Library/Developer/Xcode/DerivedData", "Xcode DerivedData — 14 projects", 4.6),
        row("Library/Caches/ms-playwright", "Playwright browsers", 2.1),
        row(".npm/_cacache", "npm cache (~/.npm)", 1.7),
        row("Library/Caches/Homebrew", "Homebrew cache", 1.0),
        row(".codex/cache", "Codex runtime cache", 0.6),
        row("Library/Caches/com.spotify.client", "Spotify cache", 0.3),
        row("Library/Caches/pip", "pip cache", 0.04),
        row("Library/Caches/com.example.thing", "Thing cache", 0.03),
        row(".codex/worktrees/old", "Old worktree", 0.5, "clutter"),
        row("Downloads/film.mov", "film.mov", 9, "clutter"),
      ],
    },
  ],
};
function sectionsFor(ticks: Ticks = new Map()): Section[] {
  return sectionsOf(
    bucketsOf(DISK, COPIES, true, undefined, true).map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: true,
      receipt: false,
    })),
    "all",
    ticks,
  );
}
const bucket = (key: Section["key"], ticks?: Ticks) => sectionsFor(ticks).find((section) => section.key === key)!;
const source = (key: Section["key"], title: string, ticks?: Ticks) =>
  sourceSections(bucket(key, ticks)).find((section) => section.source?.title === title)!;
const actionsOf = (section: Section, conversations?: number) => {
  const part = cleanPlan([section])[0];
  return rowActions(
    paneActions(section.key, { section, part, busy: false, lookOn: false, ownLook: false, needsLook: false }),
    { section, part, parts: section.source ? partsOfSource(section).length : 0, conversations },
  ).map((action) => action.title);
};
const said = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((match) => match[1]);

test("a bucket's sources add up to it, share no row, and the catch-alls stand last", () => {
  for (const key of ["optimizable", "safeToClean"] as const) {
    const whole = bucket(key);
    const sources = sourceSections(whole);
    assert.equal(
      sources.reduce((sum, section) => sum + section.bytes, 0),
      whole.bytes,
      key,
    );
    const ids = sources.flatMap((section) => section.rows.map((line) => line.entry.id));
    assert.equal(new Set(ids).size, whole.rows.length, key);
    assert.equal(ids.length, whole.rows.length, key);
  }
  assert.deepEqual(
    sourceSections(bucket("optimizable")).map((section) => section.title),
    ["Your files", "Codex", "Cursor", "Claude", "Other apps"],
  );
  assert.deepEqual(
    sourceSections(bucket("safeToClean")).map((section) => section.title),
    ["Xcode", "Playwright", "npm", "Homebrew", "Codex", "Everything else"],
  );
  // Yours and Keep are chosen item by item, and one source alone is its bucket's own row.
  assert.deepEqual(sourceSections(bucket("yours")), []);
  const one = bucket("optimizable");
  assert.deepEqual(sourceSections({ ...one, rows: one.rows.slice(0, 1) }), []);
});

test("↵ on a source takes its chosen rows and no other's, and says how much", () => {
  const codex = source("optimizable", "Codex");
  const [part] = cleanPlan([codex]);
  assert.equal(part.how, "optimize");
  assert.ok(part.entries.length === 4 && part.entries.every((entry) => entry.path.startsWith(`${H}/.codex/`)));
  assert.equal(actionsOf(codex)[0], "Optimize Codex, 4.3 GB");
  assert.equal(actionsOf(source("safeToClean", "Xcode"))[0], "Clean Xcode, 4.6 GB");
  assert.equal(actionsOf(bucket("optimizable"))[0], "Get Back 17.2 GB");
  assert.equal(actionsOf(bucket("safeToClean"))[0], "Clean All Tools, 10.4 GB");
  // A part left out: the figure on the button is what ↵ will do.
  const logs = partsOfSource(codex).find((candidate) => candidate.title === "Logs")!;
  const ticks = tickAll(
    "optimizable",
    logs.rows.map((line) => line.entry),
    false,
    new Map(),
  );
  assert.equal(actionsOf(source("optimizable", "Codex", ticks))[0], "Optimize Codex, 3.9 GB");
  assert.equal(actionsOf(bucket("optimizable", ticks))[0], "Get Back 16.8 GB");
});

test("⌘↵ on a source opens its parts, and Open Mint goes last; the bucket's own row keeps its order", () => {
  const actions = actionsOf(source("optimizable", "Codex"), 1.7 * GB);
  assert.equal(actions[1], "Choose Parts…");
  assert.ok(actions.includes("Optimize Conversations, 1.7 GB…"));
  assert.equal(actions.at(-1), "Open Mint");
  assert.equal(actionsOf(source("safeToClean", "Xcode"))[1], "Choose Items…");
  assert.equal(actionsOf(bucket("optimizable"))[1], "Open Mint");
});

test("inside Codex: its parts by name, then what it makes again, then what is yours", () => {
  const codex = source("optimizable", "Codex");
  assert.deepEqual(
    partsOfSource(codex).map((part) => part.title),
    ["Archived conversations", "Conversations", "Logs", "Pictures it made"],
  );
  assert.deepEqual(
    sameOwner(sectionsFor(), codex).map((section) => [section.key, section.rows.length, section.ticked]),
    [
      ["safeToClean", 1, 1],
      ["yours", 1, 0],
    ],
  );
  assert.deepEqual(sameOwner(sectionsFor(), source("optimizable", "Your files")), []);
  assert.deepEqual(
    partsOfSource(source("optimizable", "Your files")).map((part) => part.title),
    ["Movies", "Documents"],
  );
});

test("Choose Items… and Choose Parts… follow the source through a new Scan and new ticks", () => {
  const pushed = source("optimizable", "Codex");
  const entries = pushed.rows.map((line) => line.entry);
  const now = chooseSection(sectionsFor(tickAll("optimizable", entries, false, new Map())), pushed);
  assert.equal(now.rows.length, 4);
  assert.equal(now.ticked, 0);
  assert.equal(chooseSection([], pushed).rows.length, 0);
  // Its rows gone: none are listed, and none of the bucket's others instead.
  const others = bucket("optimizable");
  const left = { ...others, rows: others.rows.filter((line) => !entries.some((entry) => entry.id === line.entry.id)) };
  assert.equal(chooseSection([left], pushed).rows.length, 0);
});

test("a row's name and size fit the column, and a chip shows only once something is left out", () => {
  for (const section of [
    bucket("optimizable"),
    ...sourceSections(bucket("optimizable")),
    ...sourceSections(bucket("safeToClean")),
  ]) {
    const left = sourceRow(section, leftRow(section));
    assert.equal(left.tag, undefined, left.title);
    assert.ok(textWidth(left.title, 13) + textWidth(left.size, 13) <= 157, left.title);
  }
  assert.equal(sourceRow(bucket("optimizable"), leftRow(bucket("optimizable"))).title, "Everything");
  assert.equal(sourceRow(bucket("yours"), leftRow(bucket("yours"))).title, "Yours");
  const codex = source("optimizable", "Codex");
  const ticks = tickAll("optimizable", [codex.rows[0].entry], false, new Map());
  const some = source("optimizable", "Codex", ticks);
  assert.equal(sourceRow(some, leftRow(some)).tag?.text, "3");
  assert.equal(rowID(codex), "optimizable:agent:codex");
  assert.equal(rowID(bucket("optimizable")), "optimizable");
});

test("a file Mint's record does not know, or knew smaller, is as large as it is on the disk now", async () => {
  const folder = mkdtempSync(join(tmpdir(), "mint-sizes-"));
  const file = (name: string, bytes: number) => {
    writeFileSync(join(folder, name), randomBytes(bytes));
    return join(folder, name);
  };
  const [known, fresh, grown, kept] = [file("a", 4096), file("b", 400_000), file("c", 400_000), file("k", 200_000)];
  const on = (path: string) => lstatSync(path).blocks * 512;
  const look = (path: string, estimatedSavingBytes: number) =>
    ({ id: path, path, estimatedSavingBytes, kind: "compression" }) as const;
  const sizes = await addSizes(
    new Map([
      [known, 9_000_000],
      [grown, 50_000],
    ]),
    [
      look(known, 1_000),
      look(fresh, 150_000),
      look(grown, 150_000),
      look(join(folder, "gone"), 150_000),
      { id: "copy", path: join(folder, "x"), keeper: kept, estimatedSavingBytes: 200_000, kind: "copy" },
    ],
  );
  assert.equal(sizes.get(known), 9_000_000, "Mint's own measure stands");
  assert.deepEqual(
    [fresh, grown, kept].map((path) => sizes.get(path)),
    [on(fresh), on(grown), on(kept)],
  );
  assert.equal(sizes.has(join(folder, "gone")), false);
});

test("what files take now is Mint's own measure, and is not said when Mint does not know it", () => {
  const sizes = parseSizesNow({
    compressions: [{ path: "/a", allocatedBytes: 5 * GB, savingBytes: 2 * GB }, { path: 3 }, null],
    groups: [{ keeper: "/k", unitBytes: GB, victims: ["/x", "/y"] }],
  });
  const entry = (path: string, kind: "compression" | "copy", gb: number) =>
    ({ id: path, ids: [path], title: path, path, bytes: gb * GB, kind }) as const;
  assert.equal(nowBytes([entry("/a", "compression", 2)], sizes), 5 * GB);
  assert.equal(nowBytes([entry("/k", "copy", 2)], sizes), 3 * GB);
  assert.equal(nowBytes([entry("/a", "compression", 2), entry("/new", "compression", 2)], sizes), undefined);
  assert.equal(nowBytes([entry("/a", "compression", 6)], sizes), undefined, "more back than it takes: an old measure");
  assert.equal(nowBytes([entry("/a", "compression", 2)], parseSizesNow("broken")), undefined);
  const now = Date.parse("2026-12-30T10:00:00Z");
  assert.equal(parseConversations({ scannedAt: "2026-12-30T07:00:00Z", estimatedSaving: 1.7 * GB }, now), 1.7 * GB);
  assert.equal(parseConversations({ scannedAt: "2026-12-30T07:00:00Z", estimatedSaving: 0 }, now), undefined);
  assert.equal(parseConversations({ scannedAt: "2026-12-01T07:00:00Z", estimatedSaving: 1.7 * GB }, now), undefined);
  assert.equal(parseConversations(undefined, now), undefined);
});

test("the pictures say what ↵ does: the figure, before and after, and each way it comes back", () => {
  const whole = bucket("optimizable");
  const all = said(figurePicture({ section: whole, bucket: whole, appearance: "dark", now: 35.1 * GB }).svg);
  for (const words of ["17.2", "GB can come back", "of 35.1 GB", "Now, 35.1 GB", "Optimized, 17.9 GB"])
    assert.ok(all.includes(words), words);
  // Not known: no before and after, and nothing made up.
  const unknown = said(figurePicture({ section: whole, bucket: whole, appearance: "dark" }).svg);
  assert.ok(!unknown.some((words) => /^(of|Now|Optimized)\b/.test(words)), unknown.join(" | "));
  const yours = source("optimizable", "Your files");
  const ways = said(figurePicture({ section: yours, bucket: whole, appearance: "light" }).svg);
  assert.ok(ways.includes("Transparent compression") && ways.includes("Identical copies"));
  assert.ok(!ways.includes("Mint's own algorithms"));
  const tool = source("safeToClean", "Xcode");
  const words = said(figurePicture({ section: tool, bucket: bucket("safeToClean"), appearance: "dark" }).svg);
  assert.ok(words.includes("4.6") && words.includes("of 10.4 GB") && words.includes("Xcode DerivedData"));
  assert.ok(words.some((line) => line.includes("Deleted, not moved to the Trash")));
});

test("the field's dots add up to its words, within half a dot, at any size", () => {
  for (const total of [3e6, 9e7, 1.2e10, 1.78e11, 2.4e12]) {
    const unit = fieldUnit(total);
    assert.ok(total / unit <= 240 && (total / unit >= 90 || unit === 1e6), `${total}: ${unit}`);
  }
  const whole = bucket("safeToClean");
  const { svg } = figurePicture({ section: source("safeToClean", "Xcode"), bucket: whole, appearance: "dark" });
  const [lit, rest] = [...svg.matchAll(/ d="([^"]*)"/g)].map((match) => (match[1].match(/h1/g) ?? []).length);
  const unit = fieldUnit(whole.bytes);
  assert.ok(Math.abs(lit * unit - 4.6 * GB) <= unit / 2);
  assert.ok(Math.abs((lit + rest) * unit - whole.bytes) <= unit / 2);
});

test("a picture costs little and is drawn once: the whole list's stay far under Raycast's memory", () => {
  const cache = new Map();
  let bytes = 0;
  for (const key of ["optimizable", "safeToClean"] as const) {
    const whole = bucket(key);
    for (const section of [whole, ...sourceSections(whole)]) {
      const input = { section, bucket: whole, appearance: "dark" as const, now: section.bytes * 2 };
      const markdown = figureMarkdown(cache, rowID(section), input);
      assert.ok(markdown.length < 45_000, `${section.title}: ${markdown.length}`);
      assert.equal(figureMarkdown(cache, rowID(section), { ...input }), markdown);
      bytes += markdown.length;
    }
  }
  assert.ok(bytes < 400_000, `${bytes}`);
  assert.ok(cache.size <= 24);
  // The compact path holds every dot where it was asked for.
  const asked = sunflower(400, 100, 100, 90);
  const at: Array<[number, number]> = [];
  let [x, y] = [0, 0];
  for (const [, how, dx, dy] of dotsPath(asked).matchAll(/([Mm])(-?\d+) ?(-?\d+)h1/g)) {
    [x, y] = how === "M" ? [Number(dx), Number(dy)] : [x + Number(dx), y + Number(dy)];
    at.push([x, y]);
    x += 1;
  }
  const order = (list: Array<[number, number]>) => list.map(([a, b]) => `${a},${b}`).sort();
  assert.deepEqual(order(at), order(asked.map(([a, b]) => [Math.round(a * 10), Math.round(b * 10)])));
});

test("What it is names the largest first and never runs past the pane", () => {
  const entries = figureRows(bucket("safeToClean"));
  assert.equal(whatItIs(entries, 420, 14.5), "Xcode DerivedData, Playwright browsers and 6 more");
  assert.equal(whatItIs(entries.slice(0, 1), 420, 14.5), "Xcode DerivedData");
});

test("copies belong to where their space comes back, not to the folder of the file they share with", () => {
  const copy = (path: string, keeper: string, gb: number) => ({ ...file(path, gb, "copy"), keeper: `${H}/${keeper}` });
  const [bucket] = bucketsOf(
    undefined,
    {
      sessionID: "C",
      includesCompressions: true,
      items: [
        // The one that stays is Gemini's; the two that shrink are in projects (3.3 GB read "Gemini CLI", 2026-12-30).
        copy("work/app/reel.wav", ".gemini/scratch/reel.wav", 2),
        copy("work/site/reel.wav", ".gemini/scratch/reel.wav", 2),
        // Copies in two places go with the place that gives the most.
        copy(".codex/sessions/a.jsonl", "work/a.jsonl", 3),
        copy("notes/a.jsonl", "work/a.jsonl", 1),
      ],
    } as unknown as OptimizeScan,
    true,
    undefined,
    true,
  );
  const [section] = sectionsOf(
    [{ bucket, gone: new Set<string>(), reading: false, scanning: false, answered: true, receipt: false }],
    "all",
    new Map(),
  );
  const sources = sourceSections(section);
  assert.deepEqual(Object.fromEntries(sources.map((source) => [source.title, source.bytes])), {
    "Your files": 4 * GB,
    Codex: 4 * GB,
  });
  assert.deepEqual(
    partsOfSource(sources.find((source) => source.title === "Your files")!).map((part) => part.title),
    ["work"],
  );
});

test("the step that makes AI conversations smaller is on top of the figure, and says so with a plus", () => {
  const section = source("optimizable", "Codex");
  const svg = figurePicture({
    section,
    bucket: bucket("optimizable"),
    appearance: "dark",
    conversations: 0.9 * GB,
  }).svg;
  assert.ok(svg.includes(">+900 MB<") && svg.includes("On top, in AI Conversations"));
  assert.ok(!svg.includes(">+4.3 GB<"));
});
