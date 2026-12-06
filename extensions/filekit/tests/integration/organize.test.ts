import { link, mkdir, readdir, symlink, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findEmptyFolders, findLargeFiles, findOldFiles } from "../../src/lib/analyze/cleanup";
import { chooseKeeper, findDuplicates } from "../../src/lib/analyze/duplicates";
import { analyzeFolder, bar } from "../../src/lib/analyze/folder";
import { analysisCsv, analysisMarkdown } from "../../src/lib/analyze/report";
import { compileFilter, describeFilter, parseSize, validateFilter } from "../../src/lib/filter/filter";
import { kindOf } from "../../src/lib/kinds";
import { createJournal } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import { executeMoves, planIntoFolder } from "../../src/lib/organize/execute";
import { planOrganize, renderDestination, summarizeOrganize } from "../../src/lib/organize/plan";
import { PRESET_RULES, newRuleId, validateRule } from "../../src/lib/organize/rules";
import type { OrganizeRule } from "../../src/lib/organize/types";
import { mapLimit } from "../../src/lib/scan/limit";
import { scanAll } from "../../src/lib/scan/walk";
import { parseBundle, serializeBundle } from "../../src/lib/settings/bundle";
import { createMemoryStore } from "../../src/lib/storage/versioned";
import { fakeTrash, tempDir } from "../helpers";

const listDir = async (dir: string) => readdir(dir).catch(() => undefined);
const days = (n: number) => (Date.now() - n * 86_400_000) / 1000;

async function tree(dir: string) {
  return (await readdir(dir, { recursive: true })).filter((p) => !p.endsWith(".DS_Store")).sort();
}

describe("walk", () => {
  it("never follows symlinks, treats bundles as leaves, skips hidden files and honours limits", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "a/b"), { recursive: true });
    await mkdir(join(dir, "Tool.app/Contents"), { recursive: true });
    await writeFile(join(dir, "Tool.app/Contents/x"), "x");
    await writeFile(join(dir, "a/b/f.txt"), "f");
    await writeFile(join(dir, ".hidden"), "h");
    await symlink(dir, join(dir, "a/loop"));
    const { entries } = await scanAll(dir);
    expect(entries.map((e) => e.rel).sort()).toEqual(["Tool.app", "a", "a/b", "a/b/f.txt", "a/loop"]);
    expect(entries.find((e) => e.rel === "Tool.app")?.isBundle).toBe(true);
    expect(entries.find((e) => e.rel === "a/loop")?.isLink).toBe(true);
    const limited = await scanAll(dir, { maxEntries: 2 });
    expect(limited.stats.truncated).toBe(true);
    expect((await scanAll(dir, { maxDepth: 0 })).entries.map((e) => e.rel).sort()).toEqual(["Tool.app", "a"]);
  });

  it("stops when cancelled", async () => {
    const dir = await tempDir();
    for (let i = 0; i < 30; i += 1) await writeFile(join(dir, `f${i}`), "");
    const controller = new AbortController();
    controller.abort();
    await expect(scanAll(dir, { signal: controller.signal })).rejects.toMatchObject({ code: "aborted" });
  });

  it("runs work with bounded concurrency in order", async () => {
    let active = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12]);
    expect(peak).toBe(2);
  });
});

describe("filters and kinds", () => {
  it("classifies kinds and matches filters", () => {
    expect(kindOf("a.HEIC")).toBe("Images");
    expect(kindOf("setup.dmg")).toBe("Installers");
    expect(kindOf("Makefile")).toBe("Other");
    const now = Date.now();
    const match = compileFilter({ kinds: ["Images"], minBytes: 100, olderThanDays: 10, nameContains: "shot" }, now);
    const old = now - 20 * 86_400_000;
    expect(match({ name: "Screenshot.png", isDir: false, size: 200, mtimeMs: old })).toBe(true);
    expect(match({ name: "Screenshot.png", isDir: false, size: 50, mtimeMs: old })).toBe(false);
    expect(match({ name: "Screenshot.png", isDir: false, size: 200, mtimeMs: now })).toBe(false);
    expect(match({ name: "notes.txt", isDir: false, size: 200, mtimeMs: old })).toBe(false);
    expect(describeFilter({ kinds: ["Images"], minBytes: 1_000_000 })).toBe("Images · larger than 1.0 MB");
  });

  it("validates untrusted filters and parses sizes", () => {
    expect(validateFilter({ kinds: ["Images", "Nope"], extensions: [".PNG", "../x"] })).toEqual({
      ok: true,
      filter: { kinds: ["Images"], extensions: ["png"] },
    });
    expect(validateFilter({ namePattern: "(" }).ok).toBe(false);
    expect(validateFilter({ minBytes: 10, maxBytes: 5 }).ok).toBe(false);
    expect(parseSize("1.5 GB")).toBe(1_500_000_000);
    expect(parseSize("500k")).toBe(500_000);
    expect(parseSize("lots")).toBeUndefined();
  });
});

describe("organize", () => {
  const rule = (r: Partial<OrganizeRule>): OrganizeRule => ({
    id: "rule-x",
    name: "x",
    filter: {},
    destination: "{kind}",
    dateSource: "modified",
    ...r,
  });

  it("renders destination tokens and refuses unsafe ones", () => {
    const entry = {
      name: "IMG_1.HEIC",
      path: "/x/Downloads/IMG_1.HEIC",
      size: 2_000_000,
      mtimeMs: new Date(2026, 2, 5).getTime(),
      birthtimeMs: 0,
    };
    expect(renderDestination("{kind}/{yyyy}/{mm} {mon}", entry, rule({}))).toEqual({
      ok: true,
      rel: "Images/2026/03 Mar",
    });
    expect(renderDestination("{EXT}/{size}", entry, rule({}))).toEqual({ ok: true, rel: "HEIC/Medium" });
    expect(renderDestination("By {match:1}", entry, rule({ filter: { namePattern: "^([A-Z]+)_" } }))).toEqual({
      ok: true,
      rel: "By IMG",
    });
    expect(renderDestination("../escape", entry, rule({})).ok).toBe(false);
    expect(renderDestination("/abs", entry, rule({})).ok).toBe(false);
    expect(renderDestination("a:b", entry, rule({})).ok).toBe(false);
  });

  it("plans, moves, is idempotent, and undo restores files and removes created folders", async () => {
    const root = await tempDir();
    await writeFile(join(root, "a.png"), "a");
    await writeFile(join(root, "b.pdf"), "b");
    await mkdir(join(root, "Images"));
    await writeFile(join(root, "Images/a.png"), "existing");
    const { entries } = await scanAll(root, { maxDepth: 0 });
    const files = entries.filter(compileFilter({}));
    const plan = await planOrganize(root, files, rule({}), listDir);
    expect(plan.map((p) => [p.toRel, p.toName, p.status])).toEqual([
      ["Images", "a 2.png", "rename"],
      ["PDFs", "b.pdf", "move"],
    ]);
    expect(summarizeOrganize(plan)).toMatchObject({ moving: 2, renamed: 1, folders: 2 });

    const run = await executeMoves(root, plan);
    expect(run.failed).toEqual([]);
    expect(run.createdFolders).toEqual([join(root, "PDFs")]);
    expect(await tree(root)).toEqual(["Images", "Images/a 2.png", "Images/a.png", "PDFs", "PDFs/b.pdf"]);

    const again = await scanAll(root);
    const second = await planOrganize(
      root,
      again.entries.filter(compileFilter({ recursive: true })),
      rule({}),
      listDir,
    );
    expect(second.every((p) => p.status === "in-place")).toBe(true);

    const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 });
    const op = (await journal.record({
      type: "organize",
      label: "Organized",
      items: run.items,
      createdFolders: run.createdFolders,
    }))!;
    expect((await journal.list())[0].createdFolders).toEqual([join(root, "PDFs")]);
    const undone = await undoOperation(op, fakeTrash().trash);
    expect(undone.status).toBe("undone");
    expect(await tree(root)).toEqual(["Images", "Images/a.png", "a.png", "b.pdf"]);
  });

  it("keeps a created folder on undo when something new was put in it", async () => {
    const root = await tempDir();
    await writeFile(join(root, "a.zip"), "z");
    const { entries } = await scanAll(root);
    const run = await executeMoves(root, await planOrganize(root, entries, rule({}), listDir));
    await writeFile(join(root, "Archives/mine.txt"), "keep");
    const op = (await createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 }).record({
      type: "organize",
      label: "x",
      items: run.items,
      createdFolders: run.createdFolders,
    }))!;
    await undoOperation(op, fakeTrash().trash);
    expect(await tree(root)).toEqual(["Archives", "Archives/mine.txt", "a.zip"]);
  });

  it("plans moves into a review folder with free names", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "review"));
    await writeFile(join(dir, "review/a.txt"), "old");
    await writeFile(join(dir, "a.txt"), "new");
    const plan = await planIntoFolder([join(dir, "a.txt")], join(dir, "review"));
    expect(plan[0]).toMatchObject({ toName: "a 2.txt", status: "rename" });
  });

  it("validates rules and keeps presets valid", () => {
    expect(
      validateRule({ id: newRuleId(), name: "Mine", filter: { kinds: ["PDFs"] }, destination: "Docs/{yyyy}" }),
    ).toMatchObject({ dateSource: "modified" });
    expect(validateRule({ id: "bad", name: "x", filter: {}, destination: "" })).toBeUndefined();
    for (const p of PRESET_RULES) expect(validateFilter(p.filter).ok).toBe(true);
  });

  it("carries rules through settings export and still imports older files", () => {
    const r = validateRule({ id: newRuleId(), name: "Mine", filter: {}, destination: "{kind}" })!;
    const parts = {
      templates: [],
      scaffolds: [],
      workflows: [],
      favoriteFolders: [],
      typeUsage: { favorites: [], recents: [] },
      organizeRules: [r],
    };
    expect(parseBundle(serializeBundle(parts)).parts.organizeRules).toEqual([r]);
    expect(parseBundle(JSON.stringify({ app: "file-kit", format: 1, templates: [] })).parts.organizeRules).toEqual([]);
  });
});

describe("duplicates", () => {
  it("finds identical files, ignores hard links and same-size different files", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "sub"));
    const big = "x".repeat(300_000);
    await writeFile(join(dir, "a.bin"), big);
    await writeFile(join(dir, "sub/a copy.bin"), big);
    await link(join(dir, "a.bin"), join(dir, "hardlink.bin"));
    // Same size, same first and last 64 KB, different middle: only the full hash separates them.
    await writeFile(join(dir, "tricky.bin"), `${"x".repeat(150_000)}Y${"x".repeat(149_999)}`);
    await writeFile(join(dir, "other.txt"), "different");
    await writeFile(join(dir, "empty1"), "");
    await writeFile(join(dir, "empty2"), "");
    const { groups } = await findDuplicates(dir);
    expect(groups.length).toBe(1);
    expect(groups[0].files.map((f) => f.rel).sort()).toEqual(["a.bin", "sub/a copy.bin"]);
    expect(groups[0].wasted).toBe(300_000);
    expect(chooseKeeper(groups[0], "shortest-path").rel).toBe("a.bin");
    expect(chooseKeeper(groups[0], "preferred-folder", [join(dir, "sub")]).rel).toBe("sub/a copy.bin");
  });
});

describe("analysis and cleanup", () => {
  it("totals a folder once per hard link and reports kinds", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "photos"));
    await writeFile(join(dir, "photos/a.jpg"), "1234567890");
    await link(join(dir, "photos/a.jpg"), join(dir, "photos/b.jpg"));
    await writeFile(join(dir, "notes.md"), "12345");
    const a = await analyzeFolder(dir);
    expect(a.bytes).toBe(15);
    expect(a.files).toBe(2);
    expect(a.children.map((c) => [c.key, c.bytes])).toEqual([
      ["photos", 10],
      ["notes.md", 5],
    ]);
    expect(a.kinds.map((k) => k.key)).toEqual(["Images", "Documents"]);
    expect(bar(0.5, 4)).toBe("██░░");
    expect(analysisMarkdown(a)).toContain("| photos/ | 10 B |");
    expect(analysisCsv(a).split("\n")[0]).toBe("section,name,bytes,files");
  });

  it("finds large, old and empty items", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "big"), "x".repeat(2000));
    await writeFile(join(dir, "small"), "x");
    await utimes(join(dir, "small"), days(400), days(400));
    await mkdir(join(dir, "e1/e2"), { recursive: true });
    await writeFile(join(dir, "e1/.DS_Store"), "");
    await mkdir(join(dir, "full"));
    await writeFile(join(dir, "full/x"), "x");
    expect((await findLargeFiles(dir, 1000)).entries.map((e) => e.name)).toEqual(["big"]);
    expect((await findOldFiles(dir, 365)).entries.map((e) => e.name)).toEqual(["small"]);
    expect((await findEmptyFolders(dir)).entries.map((e) => e.rel)).toEqual(["e1"]);
  });
});
