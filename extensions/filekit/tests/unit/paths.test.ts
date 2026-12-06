import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  findProjectRoot,
  formatPaths,
  looksBinary,
  readTextContents,
  relativeBaseLabel,
  shellQuote,
} from "../../src/lib/actions/paths";
import {
  addFavorite,
  destinationsSpec,
  moveFavorite,
  pushRecentDestination,
  removeFavorite,
} from "../../src/lib/destinations";
import { parsePathList } from "../../src/lib/finder/selection-parse";
import { decodeDocument } from "../../src/lib/storage/versioned";
import { tempDir } from "../helpers";

describe("formatPaths", () => {
  it("formats in every style", async () => {
    const paths = ["/Users/me/My Docs/a.tar.gz", "/Users/me/My Docs/b"];
    expect(await formatPaths(paths, "path", "/Users/me")).toBe(paths.join("\n"));
    expect(await formatPaths(paths, "name", "/Users/me")).toBe("a.tar.gz\nb");
    expect(await formatPaths(paths, "stem", "/Users/me")).toBe("a.tar\nb");
    expect(await formatPaths(paths, "parent", "/Users/me")).toBe("/Users/me/My Docs");
    expect(await formatPaths(paths, "tilde", "/Users/me")).toBe("~/My Docs/a.tar.gz\n~/My Docs/b");
    expect(await formatPaths(paths, "quoted", "/Users/me")).toBe("'/Users/me/My Docs/a.tar.gz' '/Users/me/My Docs/b'");
  });

  it("makes paths relative to the git root", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "repo/.git"), { recursive: true });
    await mkdir(join(dir, "repo/src"));
    await writeFile(join(dir, "repo/src/index.ts"), "");
    expect(await findProjectRoot(join(dir, "repo/src/index.ts"))).toBe(join(dir, "repo"));
    expect(await formatPaths([join(dir, "repo/src/index.ts"), join(dir, "repo/src")], "relative")).toBe(
      "src/index.ts\nsrc",
    );
    // A selected repo folder is not relative to itself (that used to give ".").
    expect(await formatPaths([join(dir, "repo")], "relative", "/nowhere")).toBe(join(dir, "repo"));
    expect(await relativeBaseLabel([join(dir, "repo/src/index.ts")])).toBe("the repo project");
  });

  it("quotes for the shell", () => {
    expect(shellQuote("/a/b.txt")).toBe("/a/b.txt");
    expect(shellQuote("it's here")).toBe(`'it'\\''s here'`);
    expect(shellQuote("$(rm -rf ~)")).toBe("'$(rm -rf ~)'");
  });
});

describe("readTextContents", () => {
  it("joins text files with headers and refuses binaries and folders", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "alpha");
    await writeFile(join(dir, "b.md"), "beta");
    await writeFile(join(dir, "bin"), Buffer.from([1, 0, 2]));
    expect(await readTextContents([join(dir, "a.txt")])).toBe("alpha");
    expect(await readTextContents([join(dir, "a.txt"), join(dir, "b.md")])).toBe(
      "==> a.txt <==\nalpha\n\n==> b.md <==\nbeta",
    );
    await expect(readTextContents([join(dir, "bin")])).rejects.toMatchObject({ code: "not-supported" });
    await expect(readTextContents([dir])).rejects.toMatchObject({ code: "not-supported" });
  });

  it("detects binary samples", () => {
    expect(looksBinary(Buffer.from("plain text ✓"))).toBe(false);
    expect(looksBinary(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]))).toBe(true);
  });
});

describe("destinations and selection parsing", () => {
  it("keeps recents unique and capped, and reorders favorites", () => {
    let d = destinationsSpec.fallback();
    for (let i = 0; i < 12; i += 1) {
      d = pushRecentDestination(d, `/d/${i}`);
    }
    d = pushRecentDestination(d, "/d/5");
    expect(d.recents[0]).toBe("/d/5");
    expect(d.recents.length).toBe(10);
    d = addFavorite(addFavorite(addFavorite(d, { path: "/a" }), { path: "/b" }), { path: "/a" });
    expect(d.favorites.map((f) => f.path)).toEqual(["/a", "/b"]);
    expect(moveFavorite(d, "/b", -1).favorites.map((f) => f.path)).toEqual(["/b", "/a"]);
    expect(removeFavorite(d, "/a").favorites.map((f) => f.path)).toEqual(["/b"]);
  });

  it("rejects relative stored paths", () => {
    const raw = JSON.stringify({
      version: 1,
      data: { favorites: [{ path: "rel" }, { path: "/ok", name: " Work " }], recents: ["x", "/y"] },
    });
    expect(decodeDocument(raw, destinationsSpec)).toEqual({
      favorites: [{ path: "/ok", name: "Work" }],
      recents: ["/y"],
    });
  });

  it("parses AppleScript path lists", () => {
    expect(parsePathList("/a/b/\n/c d/e.txt\n\nnot a path\n/a/b/\n")).toEqual(["/a/b", "/c d/e.txt"]);
  });
});
