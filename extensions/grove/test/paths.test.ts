import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { expandEnv, isSameOrUnder, normalize, pathKey, resolveFrom } from "../src/core/paths";
import { fakeAbsolute } from "./helpers/temp";

describe("paths", () => {
  it("normalizes separators and trailing separators", () => {
    const p = fakeAbsolute("src", "repo");
    expect(normalize(p + path.sep)).toBe(p);
    expect(normalize(fakeAbsolute("src") + "/repo/")).toBe(p);
    expect(normalize(fakeAbsolute())).toBe(fakeAbsolute());
  });

  it("resolves relative paths against a base", () => {
    const base = fakeAbsolute("src", "repo", ".git", "worktrees", "wt");
    expect(resolveFrom(base, " ../../../../wt ")).toBe(fakeAbsolute("src", "wt"));
    expect(resolveFrom(base, fakeAbsolute("other"))).toBe(fakeAbsolute("other"));
  });

  it("checks containment case-insensitively and by whole segments", () => {
    const folder = fakeAbsolute("Src", "Repo");
    expect(isSameOrUnder(fakeAbsolute("src", "repo"), folder)).toBe(true);
    expect(isSameOrUnder(fakeAbsolute("src", "repo", "a.sln"), folder)).toBe(true);
    expect(isSameOrUnder(fakeAbsolute("src", "repo2"), folder)).toBe(false);
    expect(isSameOrUnder(fakeAbsolute("src", "x"), fakeAbsolute())).toBe(true);
  });

  it("keys paths case-insensitively", () => {
    expect(pathKey("D:\\Src\\A.sln")).toBe(pathKey("d:\\src\\a.SLN"));
  });

  it("expands %VAR% on Windows and $VAR / ~ elsewhere", () => {
    const env = { USERPROFILE: "C:\\Users\\someone", HOME: "/Users/someone", Path: "x" };
    expect(expandEnv("%userprofile%\\src", { platform: "win32", env, home: "C:\\Users\\someone" })).toBe(
      "C:\\Users\\someone\\src",
    );
    expect(expandEnv("%NOPE%\\src", { platform: "win32", env })).toBe("%NOPE%\\src");
    expect(expandEnv("C:\\$Recycle.Bin", { platform: "win32", env })).toBe("C:\\$Recycle.Bin");
    expect(expandEnv("~\\src", { platform: "win32", env, home: "C:\\Users\\someone" })).toBe("C:\\Users\\someone\\src");
    expect(expandEnv("$HOME/src", { platform: "darwin", env })).toBe("/Users/someone/src");
    expect(expandEnv("${HOME}/src", { platform: "darwin", env })).toBe("/Users/someone/src");
    expect(expandEnv("~/src", { platform: "darwin", env, home: "/Users/someone" })).toBe("/Users/someone/src");
    expect(expandEnv("a~b", { platform: "darwin", env, home: "/Users/someone" })).toBe("a~b");
  });
});
