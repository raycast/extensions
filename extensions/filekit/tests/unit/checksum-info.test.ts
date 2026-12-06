import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compareChecksum, extractChecksum, hashAll } from "../../src/lib/checksum";
import { folderStats, permissionString } from "../../src/lib/file-info";
import { tempDir } from "../helpers";

describe("checksums", () => {
  it("hashes with every algorithm in one pass", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "abc"), "abc");
    const d = await hashAll(join(dir, "abc"));
    expect(d.md5).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(d.sha1).toBe("a9993e364706816aba3e25717850c26c9cd0d89d");
    expect(d.sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(d.sha512.length).toBe(128);
  });

  it("finds a checksum in copied text and compares by length", async () => {
    const sha = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    expect(extractChecksum(`SHA256 (abc) = ${sha.toUpperCase()}`)).toBe(sha);
    expect(extractChecksum(`${sha}  abc`)).toBe(sha);
    expect(extractChecksum("no hash here")).toBeUndefined();
    const digests = { md5: "a".repeat(32), sha1: "b".repeat(40), sha256: sha, sha512: "c".repeat(128) };
    expect(compareChecksum(sha, digests)).toEqual({ kind: "match", algorithm: "sha256" });
    expect(compareChecksum("d".repeat(32), digests)).toEqual({ kind: "mismatch", algorithm: "md5" });
    expect(compareChecksum(undefined, digests)).toEqual({ kind: "none" });
  });
});

describe("file info", () => {
  it("totals folders without following symlinks", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "a/b"), { recursive: true });
    await writeFile(join(dir, "a/x"), "12345");
    await writeFile(join(dir, "a/b/y"), "123");
    await symlink("/usr", join(dir, "a/link"));
    const s = await folderStats(join(dir, "a"));
    expect(s).toMatchObject({ files: 3, folders: 1, truncated: false });
    expect(s.bytes).toBeGreaterThanOrEqual(8);
    expect((await folderStats(join(dir, "a"), 2)).truncated).toBe(true);
  });

  it("formats permissions", () => {
    expect(permissionString(0o100644, false, false)).toBe("-rw-r--r-- (644)");
    expect(permissionString(0o40755, true, false)).toBe("drwxr-xr-x (755)");
  });
});
