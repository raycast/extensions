import { chmod, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { copyIntoExclusive, createFile, createFolder } from "../../src/lib/filesystem/create";
import { handlers, tempDir } from "../helpers";

describe("createFile", () => {
  it("creates with content and keeps both on collision", async () => {
    const dir = await tempDir();
    const { handlers: h } = handlers();
    const a = await createFile({ dir, name: "untitled.txt", content: "one" }, h);
    const b = await createFile({ dir, name: "untitled.txt", content: "two" }, h);
    const c = await createFile({ dir, name: "untitled.txt", content: "three" }, h);
    expect(a).toMatchObject({ status: "created", path: join(dir, "untitled.txt"), renamed: false });
    expect(b).toMatchObject({ status: "created", path: join(dir, "untitled 2.txt"), renamed: true });
    expect(c).toMatchObject({ status: "created", path: join(dir, "untitled 3.txt") });
    expect(await readFile(join(dir, "untitled.txt"), "utf8")).toBe("one");
  });

  it("never overwrites under 20 parallel creates of the same name", async () => {
    const dir = await tempDir();
    const { handlers: h } = handlers();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => createFile({ dir, name: "race.txt", content: String(i) }, h)),
    );
    const paths = results.map((r) => r.path);
    expect(new Set(paths).size).toBe(20);
    const contents = await Promise.all(paths.map((p) => readFile(p, "utf8")));
    expect(new Set(contents).size).toBe(20);
    expect((await readdir(dir)).length).toBe(20);
  });

  it("skips on the skip policy and leaves the original alone", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "original");
    const { handlers: h } = handlers({ policy: "skip" });
    const result = await createFile({ dir, name: "a.txt", content: "new" }, h);
    expect(result.status).toBe("skipped");
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("original");
  });

  it("replaces by trashing the old file first", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "original");
    const { handlers: h, trashed } = handlers({ policy: "replace" });
    const result = await createFile({ dir, name: "a.txt", content: "new" }, h);
    expect(result).toMatchObject({ status: "created", replacedPath: join(dir, "a.txt") });
    expect(trashed).toEqual([join(dir, "a.txt")]);
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("new");
  });

  it("turns a declined replace confirmation into a skip", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "original");
    const { handlers: h, trashed } = handlers({ policy: "replace", confirmReplace: async () => false });
    expect((await createFile({ dir, name: "a.txt" }, h)).status).toBe("skipped");
    expect(trashed).toEqual([]);
  });

  it("follows the answer for the ask policy", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "x");
    const { handlers: h } = handlers({ policy: "ask", ask: async () => "keep-both" });
    expect((await createFile({ dir, name: "a.txt" }, h)).path).toBe(join(dir, "a 2.txt"));
  });

  it("creates dotfiles and extensionless names as typed", async () => {
    const dir = await tempDir();
    const { handlers: h } = handlers();
    await createFile({ dir, name: ".env" }, h);
    await createFile({ dir, name: "Makefile" }, h);
    expect((await createFile({ dir, name: ".env" }, h)).path).toBe(join(dir, ".env 2"));
    expect((await readdir(dir)).sort()).toEqual([".env", ".env 2", "Makefile"]);
  });

  it("creates names with spaces, Unicode and shell metacharacters literally", async () => {
    const dir = await tempDir();
    const { handlers: h } = handlers();
    for (const name of ["a; rm -rf x", "$(whoami).sh", "my file.md", "日本語.txt"]) {
      const r = await createFile({ dir, name }, h);
      expect(r.path).toBe(join(dir, name));
    }
    expect((await readdir(dir)).length).toBe(4);
  });

  it("rejects invalid names before touching the disk", async () => {
    const dir = await tempDir();
    const { handlers: h } = handlers();
    await expect(createFile({ dir, name: "a/b" }, h)).rejects.toMatchObject({ code: "invalid-name" });
    await expect(createFile({ dir, name: "  " }, h)).rejects.toMatchObject({ code: "invalid-name" });
    expect(await readdir(dir)).toEqual([]);
  });

  it("sets the execute bit only for executable templates", async () => {
    const dir = await tempDir();
    const { handlers: h } = handlers();
    const script = await createFile({ dir, name: "run.sh", content: "#!/bin/sh\n", executable: true }, h);
    const plain = await createFile({ dir, name: "notes.txt", content: "x" }, h);
    expect((await stat(script.path)).mode & 0o111).toBe(0o111);
    expect((await stat(plain.path)).mode & 0o111).toBe(0);
  });

  it.skipIf(process.getuid?.() === 0)("reports a read-only folder", async () => {
    const dir = await tempDir();
    const locked = join(dir, "locked");
    await mkdir(locked);
    await chmod(locked, 0o555);
    const { handlers: h } = handlers();
    try {
      await expect(createFile({ dir: locked, name: "a.txt" }, h)).rejects.toMatchObject({ code: "folder-read-only" });
    } finally {
      await chmod(locked, 0o755);
    }
  });

  it("reports a missing folder", async () => {
    const dir = await tempDir();
    const { handlers: h } = handlers();
    await expect(createFile({ dir: join(dir, "gone"), name: "a.txt" }, h)).rejects.toMatchObject({
      code: "folder-missing",
    });
  });
});

describe("createFolder", () => {
  it("numbers folders Finder-style and never replaces a folder", async () => {
    const dir = await tempDir();
    const { handlers: h, trashed } = handlers({ policy: "replace" });
    await createFolder(dir, "untitled folder", h);
    const second = await createFolder(dir, "untitled folder", h);
    expect(second.path).toBe(join(dir, "untitled folder 2"));
    expect(trashed).toEqual([]);
  });
});

describe("copyIntoExclusive", () => {
  it("copies a file and a folder without overwriting", async () => {
    const dir = await tempDir();
    const src = await tempDir();
    await writeFile(join(src, "photo.png"), "png");
    await mkdir(join(src, "pack"));
    await writeFile(join(src, "pack", "inner.txt"), "inner");
    await writeFile(join(dir, "photo.png"), "existing");
    const { handlers: h } = handlers();

    const file = await copyIntoExclusive(join(src, "photo.png"), false, dir, "photo.png", h);
    expect(file.path).toBe(join(dir, "photo 2.png"));
    expect(await readFile(join(dir, "photo.png"), "utf8")).toBe("existing");

    const folder = await copyIntoExclusive(join(src, "pack"), true, dir, "pack", h);
    expect(await readFile(join(folder.path, "inner.txt"), "utf8")).toBe("inner");
  });
});
