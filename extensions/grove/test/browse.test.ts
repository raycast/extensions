import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { folderWithin, groupByRepo, plural } from "../src/core/browse";
import { GitLocation, worktreeName } from "../src/core/git/location";
import { IndexedItem, IndexSnapshot } from "../src/core/index/snapshot";
import { pathKey } from "../src/core/paths";
import { SearchIndex } from "../src/core/search";
import { ItemKind } from "../src/core/scanner";
import { fakeAbsolute } from "./helpers/temp";

/** A made-up absolute path from '/'-separated segments. */
const p = (relative: string) => fakeAbsolute(...relative.split("/"));

function location(
  root: string,
  repoName: string,
  kind: GitLocation["kind"],
  commonDir: string,
  branch?: string,
  parent?: string,
): GitLocation {
  return {
    worktreeRoot: p(root),
    gitDir: path.join(p(commonDir), "worktrees", path.basename(p(root))),
    commonDir: p(commonDir),
    repoName,
    kind,
    ...(branch !== undefined ? { branch } : { detachedSha: "abc1234" }),
    ...(parent !== undefined ? { parentRepoName: parent } : {}),
  };
}

function snapshotOf(locations: GitLocation[], items: [string, GitLocation | undefined, ItemKind?][]): IndexSnapshot {
  return {
    items: items.map(([relative, where, kind]): IndexedItem => ({
      path: p(relative),
      kind: kind ?? "file",
      mtimeMs: 0,
      ...(where ? { worktreeRoot: where.worktreeRoot } : {}),
      entryIndex: 0,
      source: "catalog",
    })),
    locations: Object.fromEntries(locations.map((l) => [pathKey(l.worktreeRoot), l])),
    worktrees: [],
    folders: [],
    builtMs: 1,
    configFingerprint: "fp",
  };
}

describe("browsing by repo", () => {
  const fooMain = location("src/foo", "foo", "main", "src/foo/.git", "main");
  const fooZeta = location("src/foo-wt/zeta", "foo", "linked", "src/foo/.git", "topic/zeta");
  const fooAlpha = location("src/foo-wt/alpha", "foo", "linked", "src/foo/.git");
  const bare = location("work/Bar/feature", "Bar", "linked", "work/Bar/.bare", "feature");
  const lib = location("src/foo/libs/lib", "lib", "main", "src/foo/.git/modules/lib", "main", "foo");
  const snapshot = snapshotOf(
    [fooZeta, fooMain, lib, bare, fooAlpha],
    [
      ["src/foo", fooMain, "folder"],
      ["src/foo/src/Foo.sln", fooMain],
      ["src/foo/Build.sln", fooMain],
      ["src/foo/tools", fooMain, "folder"],
      ["src/foo-wt/zeta/Foo.sln", fooZeta],
      ["src/foo/libs/lib/Lib.sln", lib],
      ["work/Bar/feature/Bar.sln", bare],
      ["tools/b/Setup.sln", undefined],
      ["tools/a/Setup.sln", undefined],
    ],
  );
  const tree = groupByRepo(new SearchIndex(snapshot).views, Object.values(snapshot.locations));

  it("lists repos by name with submodules as repos of their own", () => {
    expect(tree.repos.map((r) => [r.label, r.home, r.itemCount])).toEqual([
      ["Bar", p("work/Bar"), 1],
      ["foo", p("src/foo"), 4],
      ["lib (submodule of foo)", p("src/foo/libs/lib"), 1],
    ]);
  });

  it("puts the main checkout first, then the worktrees by name", () => {
    const foo = tree.repos.find((r) => r.name === "foo")!;
    expect(foo.worktrees.map((w) => worktreeName(w.location))).toEqual(["foo", "alpha", "zeta"]);
    expect(foo.worktrees.map((w) => w.items.length)).toEqual([3, 0, 1]);
  });

  it("lists a worktree's items by path, without the worktree folder itself", () => {
    const main = tree.repos.find((r) => r.name === "foo")!.worktrees[0];
    expect(main.items.map((v) => v.item.path)).toEqual([
      p("src/foo/Build.sln"),
      p("src/foo/src/Foo.sln"),
      p("src/foo/tools"),
    ]);
    expect(main.items.map((v) => folderWithin(v, main.location.worktreeRoot))).toEqual(["", "src", ""]);
  });

  it("keeps items outside git apart, by path", () => {
    expect(tree.outsideGit.map((v) => v.item.path)).toEqual([p("tools/a/Setup.sln"), p("tools/b/Setup.sln")]);
  });

  it("writes counts in words", () => {
    expect([plural(1, "file"), plural(0, "file"), plural(1234, "item")]).toEqual(["1 file", "0 files", "1,234 items"]);
  });
});
