import { lstat, mkdir, readdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compressItems, extractArchive, listArchive } from "../../src/lib/archive/archive";
import { checkEntries, formatBytes, isUnsafePath } from "../../src/lib/archive/entries";
import { archiveKind, parseTarListing } from "../../src/lib/archive/tar";
import { listZip } from "../../src/lib/archive/zip";
import { runFile } from "../../src/lib/shell/run";
import { handlers, tempDir } from "../helpers";
import { writeZip } from "../zip-builder";

const h = () => handlers().handlers;

describe("entry checks", () => {
  it.each(["/etc/passwd", "../x", "a/../../x", "a\\..\\..\\x", "C:/x", "~/x"])("flags %j", (name) => {
    expect(isUnsafePath(name)).toBe(true);
  });

  it.each(["a/b.txt", "./a", "dir/", "a..b/c"])("allows %j", (name) => {
    expect(isUnsafePath(name)).toBe(false);
  });

  it("rejects writing through a symlink, special files, escaping hard links and oversize archives", () => {
    const base = { size: 1, isDirectory: false, isSymlink: false };
    expect(
      checkEntries([
        { ...base, name: "link", isSymlink: true },
        { ...base, name: "link/evil" },
      ]).ok,
    ).toBe(false);
    expect(checkEntries([{ ...base, name: "dev", isSpecial: true }]).ok).toBe(false);
    expect(checkEntries([{ ...base, name: "h", hardlinkTarget: "../../etc/passwd" }]).ok).toBe(false);
    expect(checkEntries([{ ...base, name: "big", size: 11 }], { maxTotalBytes: 10, maxEntries: 10 }).ok).toBe(false);
    expect(
      checkEntries(
        [
          { ...base, name: "a" },
          { ...base, name: "b" },
        ],
        { maxTotalBytes: 10, maxEntries: 1 },
      ).ok,
    ).toBe(false);
    expect(
      checkEntries([
        { ...base, name: "ok/link", isSymlink: true },
        { ...base, name: "ok/file" },
      ]),
    ).toMatchObject({ ok: true, symlinks: 1 });
  });

  it("formats sizes", () => {
    expect(formatBytes(999)).toBe("999 B");
    expect(formatBytes(1_500_000)).toBe("1.5 MB");
    expect(formatBytes(10 * 1024 ** 3)).toBe("10.7 GB");
  });

  it("recognises archive names", () => {
    expect(archiveKind("a.ZIP")).toEqual({ kind: "zip", base: "a" });
    expect(archiveKind("src.tar.gz")).toEqual({ kind: "tar", base: "src" });
    expect(archiveKind("x.tgz")).toEqual({ kind: "tar", base: "x" });
    expect(archiveKind("notes.gz")).toBeUndefined();
  });

  it("parses tar listings by position", () => {
    const names = "dir/\ndir/a b.txt\nlink\nhard\n";
    const verbose = [
      "drwxr-xr-x  0 me     staff       0 Dec  2 10:00 dir/",
      "-rw-r--r--  0 me     staff      12 Dec  2 10:00 dir/a b.txt",
      "lrwxr-xr-x  0 me     staff       0 Dec  2 10:00 link -> /etc",
      "hrw-r--r--  0 me     staff       0 Dec  2 10:00 hard link to ../x",
    ].join("\n");
    expect(parseTarListing(names, verbose)).toEqual([
      { name: "dir/", size: 0, isDirectory: true, isSymlink: false, isSpecial: false },
      { name: "dir/a b.txt", size: 12, isDirectory: false, isSymlink: false, isSpecial: false },
      { name: "link", size: 0, isDirectory: false, isSymlink: true, isSpecial: false },
      { name: "hard", size: 0, isDirectory: false, isSymlink: false, hardlinkTarget: "../x", isSpecial: false },
    ]);
  });
});

describe("zip listing", () => {
  it("reads names, sizes, folders and symlinks from the central directory", async () => {
    const dir = await tempDir();
    await writeZip(join(dir, "t.zip"), [
      { name: "folder/" },
      { name: "folder/ünïcode.txt", data: "hello" },
      { name: "folder/link", data: "../x", mode: 0o120777 },
    ]);
    expect(await listZip(join(dir, "t.zip"))).toEqual([
      { name: "folder/", size: 0, isDirectory: true, isSymlink: false, isSpecial: false },
      { name: "folder/ünïcode.txt", size: 5, isDirectory: false, isSymlink: false, isSpecial: false },
      { name: "folder/link", size: 4, isDirectory: false, isSymlink: true, isSpecial: false },
    ]);
  });

  it("rejects files that aren't zips", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "fake.zip"), "not a zip at all");
    await expect(listArchive(join(dir, "fake.zip"))).rejects.toMatchObject({ code: "unsafe-archive" });
  });
});

describe("compress and extract", () => {
  it("zips one item with its name and round-trips it", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "proj/src"), { recursive: true });
    await writeFile(join(dir, "proj/src/a.txt"), "alpha");
    const zipped = await compressItems([join(dir, "proj")], h());
    expect(zipped.path).toBe(join(dir, "proj.zip"));
    const extracted = await extractArchive(zipped.path, h());
    // Single top-level folder is hoisted; "proj" exists, so it becomes "proj 2".
    expect(extracted.path).toBe(join(dir, "proj 2"));
    expect(await readFile(join(extracted.path, "src/a.txt"), "utf8")).toBe("alpha");
    expect((await readdir(dir)).filter((n) => n.startsWith(".filekit"))).toEqual([]);
  });

  it("zips several items into Archive.zip, including names starting with a dash", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "-rf"), "dash");
    await writeFile(join(dir, "b.txt"), "b");
    const zipped = await compressItems([join(dir, "-rf"), join(dir, "b.txt")], h());
    expect(zipped.path).toBe(join(dir, "Archive.zip"));
    expect((await listZip(zipped.path)).map((e) => e.name).sort()).toEqual(["-rf", "b.txt"]);
    const extracted = await extractArchive(zipped.path, h());
    expect(extracted.path).toBe(join(dir, "Archive"));
    expect((await readdir(extracted.path)).sort()).toEqual(["-rf", "b.txt"]);
  });

  it("refuses items from different folders", async () => {
    const a = await tempDir();
    const b = await tempDir();
    await writeFile(join(a, "x"), "");
    await writeFile(join(b, "y"), "");
    await expect(compressItems([join(a, "x"), join(b, "y")], h())).rejects.toMatchObject({ code: "not-supported" });
  });

  it("refuses path traversal and leaves nothing behind", async () => {
    const dir = await tempDir();
    await writeZip(join(dir, "evil.zip"), [{ name: "../../escaped.txt", data: "pwned" }]);
    await expect(extractArchive(join(dir, "evil.zip"), h())).rejects.toMatchObject({ code: "unsafe-archive" });
    expect(await readdir(dir)).toEqual(["evil.zip"]);
  });

  it("refuses writing through a symlink entry", async () => {
    const dir = await tempDir();
    await writeZip(join(dir, "evil.zip"), [
      { name: "link", data: "/tmp", mode: 0o120777 },
      { name: "link/planted.txt", data: "pwned" },
    ]);
    await expect(extractArchive(join(dir, "evil.zip"), h())).rejects.toMatchObject({ code: "unsafe-archive" });
  });

  it("removes extracted symlinks that point outside", async () => {
    const dir = await tempDir();
    await writeZip(join(dir, "links.zip"), [
      { name: "inside.txt", data: "ok" },
      { name: "good", data: "inside.txt", mode: 0o120777 },
      { name: "bad", data: "../../../../etc/passwd", mode: 0o120777 },
      { name: "abs", data: "/etc/passwd", mode: 0o120777 },
    ]);
    const result = await extractArchive(join(dir, "links.zip"), h());
    expect(result.removedLinks).toBe(2);
    expect((await readdir(result.path)).sort()).toEqual(["good", "inside.txt"]);
    expect((await lstat(join(result.path, "good"))).isSymbolicLink()).toBe(true);
  });

  it("extracts tar.gz archives", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "src"));
    await writeFile(join(dir, "src/a.txt"), "a");
    await symlink("a.txt", join(dir, "src/alias"));
    await runFile("/usr/bin/tar", ["-czf", join(dir, "bundle.tar.gz"), "-C", dir, "src"]);
    const result = await extractArchive(join(dir, "bundle.tar.gz"), h());
    expect(result.path).toBe(join(dir, "src 2"));
    expect((await readdir(result.path)).sort()).toEqual(["a.txt", "alias"]);
  });

  it("refuses tar archives with parent paths", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "inner"));
    await writeFile(join(dir, "x.txt"), "x");
    await runFile("/usr/bin/tar", ["-cf", join(dir, "evil.tar"), "-C", join(dir, "inner"), "../x.txt"]);
    await expect(extractArchive(join(dir, "evil.tar"), h())).rejects.toMatchObject({ code: "unsafe-archive" });
  });
});
