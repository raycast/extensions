import { lstat, mkdir, readdir, readFile, readlink, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCut, cutSpec, pasteCut } from "../../src/lib/actions/cut";
import { fingerprint } from "../../src/lib/filesystem/stat";
import {
  copyInto,
  duplicate,
  duplicateName,
  isSameOrInside,
  moveInto,
  publishTemp,
  renameNoReplace,
  renameSafely,
  type TransferDeps,
} from "../../src/lib/filesystem/transfer";
import { createJournal } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import { createMemoryStore, decodeDocument } from "../../src/lib/storage/versioned";
import { fakeTrash, handlers, tempDir } from "../helpers";

/** Simulates a move across volumes: rename always fails with EXDEV. */
const crossVolume: TransferDeps = {
  rename: async () => {
    const error = new Error("cross-device link") as Error & { code: string };
    error.code = "EXDEV";
    throw error;
  },
};

async function tree(dir: string) {
  return (await readdir(dir, { recursive: true })).sort();
}

describe("renameNoReplace", () => {
  it("never replaces an existing file", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a"), "A");
    await writeFile(join(dir, "b"), "B");
    await expect(renameNoReplace(join(dir, "a"), join(dir, "b"))).rejects.toMatchObject({ code: "EEXIST" });
    expect(await readFile(join(dir, "b"), "utf8")).toBe("B");
    expect(await readFile(join(dir, "a"), "utf8")).toBe("A");
  });

  it("never replaces an empty folder", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "src"));
    await mkdir(join(dir, "dest"));
    await expect(renameNoReplace(join(dir, "src"), join(dir, "dest"))).rejects.toMatchObject({ code: "EEXIST" });
  });

  it("copies, verifies, then removes the source across volumes", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "pack/inner"), { recursive: true });
    await writeFile(join(dir, "pack/inner/x.txt"), "x");
    await symlink("inner/x.txt", join(dir, "pack/link"));
    await mkdir(join(dir, "dest"));
    expect(await renameNoReplace(join(dir, "pack"), join(dir, "dest/pack"), crossVolume)).toBe("copied");
    expect(await tree(join(dir, "dest/pack"))).toEqual(["inner", "inner/x.txt", "link"]);
    expect(await readlink(join(dir, "dest/pack/link"))).toBe("inner/x.txt");
    await expect(lstat(join(dir, "pack"))).rejects.toThrow();
  });

  it("keeps the source when a cross-volume copy fails", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "a");
    await expect(renameNoReplace(join(dir, "a.txt"), join(dir, "missing-dir/a.txt"), crossVolume)).rejects.toThrow();
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("a");
  });
});

describe("renameSafely", () => {
  it("handles case-only renames", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "readme.md"), "x");
    await renameSafely(join(dir, "readme.md"), join(dir, "README.md"));
    expect(await readdir(dir)).toEqual(["README.md"]);
  });

  it("refuses to rename onto another file", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a"), "A");
    await writeFile(join(dir, "b"), "B");
    await expect(renameSafely(join(dir, "a"), join(dir, "b"))).rejects.toMatchObject({ code: "EEXIST" });
  });
});

describe("moveInto / copyInto", () => {
  it("moves with keep-both naming and leaves the existing file alone", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "dest"));
    await writeFile(join(dir, "a.txt"), "new");
    await writeFile(join(dir, "dest/a.txt"), "old");
    const result = await moveInto(join(dir, "a.txt"), join(dir, "dest"), handlers().handlers);
    expect(result.path).toBe(join(dir, "dest/a 2.txt"));
    expect(await readFile(join(dir, "dest/a.txt"), "utf8")).toBe("old");
  });

  it("rejects moving or copying a folder into itself", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "f/sub"), { recursive: true });
    await expect(moveInto(join(dir, "f"), join(dir, "f/sub"), handlers().handlers)).rejects.toMatchObject({
      code: "invalid-destination",
    });
    await expect(copyInto(join(dir, "f"), join(dir, "f"), handlers().handlers)).rejects.toMatchObject({
      code: "invalid-destination",
    });
  });

  it("detects 'into itself' through a symlinked destination", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "f/sub"), { recursive: true });
    await symlink(join(dir, "f/sub"), join(dir, "alias"));
    await expect(moveInto(join(dir, "f"), join(dir, "alias"), handlers().handlers)).rejects.toMatchObject({
      code: "invalid-destination",
    });
  });

  it("copies folders with symlinks verbatim", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "f"));
    await writeFile(join(dir, "f/a"), "a");
    await symlink("/etc/hosts", join(dir, "f/hosts"));
    await mkdir(join(dir, "dest"));
    const result = await copyInto(join(dir, "f"), join(dir, "dest"), handlers().handlers);
    expect(await readlink(join(result.path, "hosts"))).toBe("/etc/hosts");
    expect(await readFile(join(dir, "f/a"), "utf8")).toBe("a");
  });

  it("names duplicates like Finder", async () => {
    expect(duplicateName("photo.png", false)).toBe("photo copy.png");
    expect(duplicateName(".env", false)).toBe(".env copy");
    expect(duplicateName("pack", true)).toBe("pack copy");
    const dir = await tempDir();
    await writeFile(join(dir, "photo.png"), "p");
    const h = handlers({ policy: "replace" }).handlers;
    expect((await duplicate(join(dir, "photo.png"), h)).path).toBe(join(dir, "photo copy.png"));
    expect((await duplicate(join(dir, "photo.png"), h)).path).toBe(join(dir, "photo copy 2.png"));
  });

  it("publishes a temp file under a free name and cleans up on skip", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "out.zip"), "existing");
    await writeFile(join(dir, ".tmp1"), "zip1");
    expect((await publishTemp(join(dir, ".tmp1"), dir, "out.zip", handlers().handlers)).path).toBe(
      join(dir, "out 2.zip"),
    );
    await writeFile(join(dir, ".tmp2"), "zip2");
    expect((await publishTemp(join(dir, ".tmp2"), dir, "out.zip", handlers({ policy: "skip" }).handlers)).status).toBe(
      "skipped",
    );
    expect((await readdir(dir)).sort()).toEqual(["out 2.zip", "out.zip"]);
  });

  it("checks containment by path segments", () => {
    expect(isSameOrInside("/a/bc", "/a/b")).toBe(false);
    expect(isSameOrInside("/a/b/c", "/a/b")).toBe(true);
    expect(isSameOrInside("/a/b", "/a/b/")).toBe(true);
  });
});

describe("cut and paste", () => {
  it("moves items, skips ones already there, and keeps failed ones", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "dest"));
    await writeFile(join(dir, "a.txt"), "a");
    await writeFile(join(dir, "dest/here.txt"), "h");
    await writeFile(join(dir, "dest/b.txt"), "existing");
    await writeFile(join(dir, "b.txt"), "b");
    const cut = await buildCut([join(dir, "a.txt"), join(dir, "dest/here.txt"), join(dir, "b.txt")]);
    const result = await pasteCut(cut, join(dir, "dest"), handlers({ policy: "skip" }).handlers);
    expect(result.outcomes.map((o) => o.result)).toEqual(["moved", "already-here", "skipped"]);
    expect(result.remaining.map((i) => i.path)).toEqual([join(dir, "b.txt")]);
  });

  it("refuses an item replaced by something else since the cut", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "dest"));
    await writeFile(join(dir, "a.txt"), "a");
    const cut = await buildCut([join(dir, "a.txt")]);
    await renameNoReplace(join(dir, "a.txt"), join(dir, "old.txt"));
    await writeFile(join(dir, "a.txt"), "impostor");
    const result = await pasteCut(cut, join(dir, "dest"), handlers().handlers);
    expect(result.outcomes[0]).toMatchObject({ result: "failed", keep: false });
    expect(result.remaining).toEqual([]);
    expect(await readdir(join(dir, "dest"))).toEqual([]);
  });

  it("drops corrupt cut records", () => {
    expect(
      decodeDocument(JSON.stringify({ version: 1, data: { operation: "copy", createdAt: 1, items: [] } }), cutSpec),
    ).toBeNull();
    expect(
      decodeDocument(
        JSON.stringify({
          version: 1,
          data: { operation: "cut", createdAt: 1, items: [{ path: "rel", ino: 1, dev: 1, isDirectory: false }] },
        }),
        cutSpec,
      ),
    ).toBeNull();
  });
});

describe("undo for move, rename and copy", () => {
  it("moves a moved item back, and refuses when the old spot is taken", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "dest"));
    await writeFile(join(dir, "a.txt"), "a");
    const moved = await moveInto(join(dir, "a.txt"), join(dir, "dest"), handlers().handlers);
    const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 100 });
    const op = (await journal.record({
      type: "move",
      label: "Moved",
      items: [
        {
          path: moved.path,
          originalPath: join(dir, "a.txt"),
          fingerprint: (await fingerprint(moved.path, { tree: true }))!,
        },
      ],
    }))!;

    await writeFile(join(dir, "a.txt"), "someone else");
    const blocked = await undoOperation(op, fakeTrash().trash);
    expect(blocked.status).toBe("failed");
    expect(blocked.summary).toMatch(/Something else/);
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("someone else");

    await renameNoReplace(join(dir, "a.txt"), join(dir, "other.txt"));
    expect((await undoOperation(op, fakeTrash().trash)).status).toBe("undone");
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("a");
  });

  it("refuses to undo a folder copy whose contents changed", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "f"));
    await writeFile(join(dir, "f/x"), "x");
    await mkdir(join(dir, "dest"));
    const copied = await copyInto(join(dir, "f"), join(dir, "dest"), handlers().handlers);
    const op = (await createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 }).record({
      type: "copy",
      label: "Copied",
      items: [{ path: copied.path, fingerprint: (await fingerprint(copied.path, { tree: true }))! }],
    }))!;
    await writeFile(join(copied.path, "new-work.txt"), "work");
    const t = fakeTrash();
    expect((await undoOperation(op, t.trash)).status).toBe("failed");
    expect(t.trashed).toEqual([]);
  });
});

describe("tool output through temp files", () => {
  it("publishes a tool's file under a free name and cleans up when the tool fails", async () => {
    const { produceViaTemp, produceManyViaTemp } = await import("../../src/lib/filesystem/transfer");
    const dir = await tempDir();
    await writeFile(join(dir, "out.txt"), "keep");
    const { handlers: h } = handlers();
    const r = await produceViaTemp(dir, "out.txt", (t) => writeFile(t, "new", { flag: "wx" }), h);
    expect(r).toMatchObject({ status: "created", path: join(dir, "out 2.txt") });
    await expect(
      produceViaTemp(
        dir,
        "bad.txt",
        async (t) => {
          await writeFile(t, "partial", { flag: "wx" });
          throw new Error("tool failed");
        },
        h,
      ),
    ).rejects.toThrow("tool failed");
    const folder = await produceViaTemp(dir, "pages", (t) => writeFile(join(t, "1.png"), "x", { flag: "wx" }), h, true);
    expect(folder).toMatchObject({ status: "created", path: join(dir, "pages") });
    const many = await produceManyViaTemp(
      [
        { dir, name: "a.txt" },
        { dir, name: "out.txt" },
      ],
      async (temps) => {
        for (const t of temps) await writeFile(t, "m", { flag: "wx" });
      },
      h,
    );
    expect(many.map((m) => (m.status === "created" ? m.path : ""))).toEqual([
      join(dir, "a.txt"),
      join(dir, "out 3.txt"),
    ]);
    await expect(
      produceManyViaTemp(
        [{ dir, name: "c.txt" }],
        async (temps) => {
          await writeFile(temps[0], "x", { flag: "wx" });
          throw new Error("boom");
        },
        h,
      ),
    ).rejects.toThrow("boom");
    expect((await readdir(dir)).sort()).toEqual(["a.txt", "out 2.txt", "out 3.txt", "out.txt", "pages"]);
  });

  it("swaps in a tool's new version with a backup, or leaves the original alone", async () => {
    const { replaceWithOutput } = await import("../../src/lib/dev/replace");
    const dir = await tempDir();
    const file = join(dir, "doc.pdf");
    await writeFile(file, "v1");
    const { backupPath } = await replaceWithOutput(file, (t) => writeFile(t, "v2", { flag: "wx" }), join(dir, "b"));
    expect(await readFile(file, "utf8")).toBe("v2");
    expect(await readFile(backupPath, "utf8")).toBe("v1");
    await expect(
      replaceWithOutput(
        file,
        async () => {
          throw new Error("nope");
        },
        join(dir, "b"),
      ),
    ).rejects.toThrow("nope");
    expect(await readFile(file, "utf8")).toBe("v2");
    expect((await readdir(dir)).filter((n) => n.startsWith(".filekit"))).toEqual([]);
  });
});
