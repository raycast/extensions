import { mkdir, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createJournal } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import { createMemoryStore, decodeDocument } from "../../src/lib/storage/versioned";
import { compareFolders, countStatuses, listTree, VERSIONS_DIR } from "../../src/lib/sync/compare";
import { executeSync } from "../../src/lib/sync/execute";
import { planOneWay, planTwoWay, stateFrom, summarizeActions } from "../../src/lib/sync/plan";
import { newProfile, stateSpec, syncProfilesSpec, validateProfiles } from "../../src/lib/sync/profiles";
import { fakeTrash, handlers, tempDir } from "../helpers";

const T0 = new Date("2024-01-01T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

async function put(path: string, content: string, when = T0) {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
  await utimes(path, when, when);
}

/** source a, destination b, with one of each kind of difference. */
async function fixture() {
  const root = await tempDir();
  const a = join(root, "a");
  const b = join(root, "b");
  await put(join(a, "same.txt"), "same");
  await put(join(b, "same.txt"), "same");
  await put(join(a, "new.txt"), "new");
  await put(join(a, "album", "1.jpg"), "one");
  await put(join(a, "album", "2.jpg"), "two");
  await put(join(a, "changed.txt"), "v2", at(10));
  await put(join(b, "changed.txt"), "v1", at(0));
  await put(join(a, "edited-there.txt"), "old", at(0));
  await put(join(b, "edited-there.txt"), "edited on b", at(30));
  await put(join(b, "extra.txt"), "only on b");
  await put(join(b, "old-folder", "x.txt"), "x");
  await put(join(a, "clash"), "a file");
  await put(join(b, "clash", "inside.txt"), "a folder");
  await put(join(a, "node_modules", "big.js"), "ignored");
  return { root, a, b };
}

const statusOf = (entries: { rel: string; status: string }[]) =>
  Object.fromEntries(entries.map((e) => [e.rel, e.status]));

describe("compare folders", () => {
  it("classifies every difference and collapses whole folders", async () => {
    const { a, b } = await fixture();
    const { entries } = await compareFolders(a, b, { ignore: ["node_modules/"] });
    expect(statusOf(entries)).toEqual({
      "same.txt": "identical",
      "new.txt": "new",
      album: "new",
      "changed.txt": "modified",
      "edited-there.txt": "dest-newer",
      "extra.txt": "only-dest",
      "old-folder": "only-dest",
      clash: "conflict",
    });
    expect(entries.find((e) => e.rel === "album")?.source).toMatchObject({ isDir: true, files: 2, size: 6 });
    expect(countStatuses(entries)).toEqual({
      identical: 1,
      new: 3,
      modified: 1,
      "dest-newer": 1,
      "only-dest": 2,
      conflict: 1,
    });
  });

  it("treats close times as equal and checks contents in checksum mode", async () => {
    const root = await tempDir();
    await put(join(root, "a", "f.txt"), "aaaa", T0);
    await put(join(root, "b", "f.txt"), "bbbb", new Date(T0.getTime() + 1500));
    expect((await compareFolders(join(root, "a"), join(root, "b"))).entries[0].status).toBe("identical");
    const deep = (await compareFolders(join(root, "a"), join(root, "b"), { method: "checksum" })).entries[0];
    expect(deep).toMatchObject({ status: "modified", reason: "Same size and date, different contents" });
    await put(join(root, "b", "f.txt"), "aaaa", at(60));
    expect((await compareFolders(join(root, "a"), join(root, "b"), { method: "checksum" })).entries[0].status).toBe(
      "identical",
    );
    await expect(listTree(join(root, "missing"))).rejects.toMatchObject({ code: "folder-missing" });
  });
});

describe("one-way sync", () => {
  it("plans by mode", async () => {
    const { a, b } = await fixture();
    const { entries } = await compareFolders(a, b, { ignore: ["node_modules/"] });
    const kinds = (mode: "update" | "mirror" | "copy-new", conflicts?: "skip" | "source" | "keep-both") =>
      Object.fromEntries(planOneWay(entries, { mode, conflicts }).map((x) => [x.rel, x.kind]));
    expect(kinds("update")).toEqual({
      "new.txt": "copy",
      album: "copy",
      "changed.txt": "replace",
      "edited-there.txt": "skip",
      clash: "skip",
    });
    expect(kinds("mirror")).toMatchObject({ "extra.txt": "remove", "old-folder": "remove" });
    expect(kinds("copy-new")).toMatchObject({ "changed.txt": "skip", "new.txt": "copy" });
    expect(kinds("update", "keep-both")["edited-there.txt"]).toBe("copy-both");
    expect(kinds("update", "source")["edited-there.txt"]).toBe("replace");
    const excluded = planOneWay(entries, { mode: "update", exclude: new Set(["new.txt"]) });
    expect(excluded.find((x) => x.rel === "new.txt")).toMatchObject({ kind: "skip", reason: "Excluded" });
    expect(summarizeActions(planOneWay(entries, { mode: "mirror" }))).toMatchObject({
      copy: 2,
      replace: 1,
      remove: 2,
      skip: 2,
    });
  });

  it("mirrors, keeps old versions aside, finishes on a second run, and undoes", async () => {
    const { a, b } = await fixture();
    const opts = { ignore: ["node_modules/"] };
    const plan = planOneWay((await compareFolders(a, b, opts)).entries, { mode: "mirror", conflicts: "keep-both" });
    const result = await executeSync(
      plan,
      { a, b },
      { handlers: handlers().handlers, sideNames: { a: "Mac", b: "Drive" } },
    );
    expect(result.failed).toEqual([]);
    expect(await readFile(join(b, "changed.txt"), "utf8")).toBe("v2");
    expect((await stat(join(b, "changed.txt"))).mtimeMs).toBe(at(10).getTime());
    expect(await readFile(join(b, "album", "2.jpg"), "utf8")).toBe("two");
    expect(await readFile(join(b, "edited-there (from Mac).txt"), "utf8")).toBe("old");
    expect(await readFile(join(b, "edited-there.txt"), "utf8")).toBe("edited on b");
    const [run] = await readdir(join(b, VERSIONS_DIR));
    expect((await readdir(join(b, VERSIONS_DIR, run))).sort()).toEqual(["changed.txt", "extra.txt", "old-folder"]);
    expect(await readFile(join(b, VERSIONS_DIR, run, "changed.txt"), "utf8")).toBe("v1");

    // Nothing left to do except the reviewed conflicts.
    const again = planOneWay((await compareFolders(a, b, opts)).entries, { mode: "mirror" });
    expect(again.filter((x) => x.kind !== "skip").map((x) => x.rel)).toEqual(["edited-there (from Mac).txt"]);

    const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 });
    const op = (await journal.record({
      type: "sync",
      label: "Sync",
      items: result.items,
      createdFolders: result.createdFolders,
    }))!;
    const undone = await undoOperation(op, fakeTrash().trash);
    expect(undone.status).toBe("undone");
    expect(await readFile(join(b, "changed.txt"), "utf8")).toBe("v1");
    expect(await readFile(join(b, "extra.txt"), "utf8")).toBe("only on b");
    expect(await readFile(join(b, "old-folder", "x.txt"), "utf8")).toBe("x");
    const left = (await readdir(b)).filter((n) => n !== VERSIONS_DIR).sort();
    expect(left).toEqual(["changed.txt", "clash", "edited-there.txt", "extra.txt", "old-folder", "same.txt"]);
  });

  it("reports what it couldn't do and keeps going", async () => {
    const root = await tempDir();
    const a = join(root, "a");
    const b = join(root, "b");
    await put(join(a, "one.txt"), "1");
    await put(join(a, "two.txt"), "2");
    await mkdir(b);
    const plan = planOneWay((await compareFolders(a, b)).entries, { mode: "update" });
    await rm(join(a, "one.txt"));
    const r = await executeSync(plan, { a, b }, { handlers: handlers().handlers });
    expect(r.failed.map((f) => f.rel)).toEqual(["one.txt"]);
    expect(await readFile(join(b, "two.txt"), "utf8")).toBe("2");
  });
});

describe("two-way sync", () => {
  it("follows changes since the last sync and flags edits on both sides", async () => {
    const root = await tempDir();
    const a = join(root, "a");
    const b = join(root, "b");
    for (const side of [a, b]) {
      await put(join(side, "keep.txt"), "k");
      await put(join(side, "edit-a.txt"), "1");
      await put(join(side, "edit-b.txt"), "1");
      await put(join(side, "both.txt"), "1");
      await put(join(side, "gone-a.txt"), "1");
    }
    const state = stateFrom((await listTree(a)).items, (await listTree(b)).items);
    expect(Object.keys(state).sort()).toEqual(["both.txt", "edit-a.txt", "edit-b.txt", "gone-a.txt", "keep.txt"]);
    await put(join(a, "edit-a.txt"), "2", at(5));
    await put(join(b, "edit-b.txt"), "2", at(5));
    await put(join(a, "both.txt"), "from a", at(5));
    await put(join(b, "both.txt"), "from b", at(6));
    await rm(join(a, "gone-a.txt"));
    await put(join(b, "new-b.txt"), "n");
    const plan = planTwoWay((await listTree(a)).items, (await listTree(b)).items, state);
    expect(plan.map((x) => `${x.kind}:${x.rel}:${x.from}>${x.to}`)).toEqual([
      "skip:both.txt:a>b",
      "replace:edit-a.txt:a>b",
      "replace:edit-b.txt:b>a",
      "remove:gone-a.txt:b>b",
      "copy:new-b.txt:b>a",
    ]);
    const r = await executeSync(plan, { a, b }, { handlers: handlers().handlers });
    expect(r.failed).toEqual([]);
    expect(await readFile(join(b, "edit-a.txt"), "utf8")).toBe("2");
    expect(await readFile(join(a, "edit-b.txt"), "utf8")).toBe("2");
    expect(await readFile(join(a, "new-b.txt"), "utf8")).toBe("n");
    expect((await readdir(b)).includes("gone-a.txt")).toBe(false);
    const both = planTwoWay((await listTree(a)).items, (await listTree(b)).items, state, { conflicts: "keep-both" });
    expect(both.filter((x) => x.kind === "copy-both")).toHaveLength(2);
    const next = stateFrom((await listTree(a)).items, (await listTree(b)).items);
    expect(planTwoWay((await listTree(a)).items, (await listTree(b)).items, next).map((x) => x.kind)).toEqual(["skip"]);
  });

  it("copies a file back when it was deleted on one side but edited on the other", () => {
    const x = new Map([["f.txt", { size: 5, mtimeMs: 2000_000, isDir: false }]]);
    const plan = planTwoWay(x, new Map(), { "f.txt": { size: 1, mtimeMs: 0 } });
    expect(plan).toEqual([{ kind: "copy", rel: "f.txt", from: "a", to: "b", isDir: false, bytes: 5 }]);
  });
});

describe("sync profiles", () => {
  it("validates profiles and state", () => {
    const p = newProfile({
      name: "Backup",
      source: "/Users/me/Work",
      dest: "/Volumes/Drive/Work",
      mode: "mirror",
      method: "quick",
      conflicts: "skip",
      ignore: ["node_modules/"],
    });
    expect(validateProfiles([p, { ...p, id: "bad" }, { ...p, id: "sync-2", dest: "relative" }])).toEqual([p]);
    expect(decodeDocument(JSON.stringify({ version: 1, data: [p] }), syncProfilesSpec)).toEqual([p]);
    expect(
      decodeDocument(
        JSON.stringify({ version: 1, data: { "a.txt": { size: 1, mtimeMs: 2 }, "../x": { size: 1, mtimeMs: 2 } } }),
        stateSpec("sync-1"),
      ),
    ).toEqual({ "a.txt": { size: 1, mtimeMs: 2 } });
  });
});
