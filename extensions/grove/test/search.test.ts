import * as path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { GitLocation } from "../src/core/git/location";
import { IndexedItem } from "../src/core/index/snapshot";
import { pathKey } from "../src/core/paths";
import { shortBranch } from "../src/core/present";
import { DEFAULT_MAX_RESULTS, SearchIndex } from "../src/core/search";
import { fakeAbsolute } from "./helpers/temp";

const BASE = Date.UTC(2026, 10, 1);
let items: IndexedItem[];
let locations: Record<string, GitLocation>;
beforeEach(() => {
  items = [];
  locations = {};
});

/** A made-up absolute path from '/'-separated segments ("src/foo/Foo.sln"). */
const p = (relative: string) => fakeAbsolute(...relative.split("/"));

function repo(
  root: string,
  repoName: string,
  kind: GitLocation["kind"],
  branch?: string,
  parent?: string,
): GitLocation {
  const location: GitLocation = {
    worktreeRoot: p(root),
    gitDir: path.join(p(root), ".git"),
    commonDir: p(`common/${repoName}`),
    repoName,
    kind,
    ...(branch !== undefined ? { branch } : { detachedSha: "abc1234" }),
    ...(parent !== undefined ? { parentRepoName: parent } : {}),
  };
  locations[pathKey(location.worktreeRoot)] = location;
  return location;
}

function file(relative: string, location?: GitLocation, minutesAfterBase = 0): void {
  items.push({
    path: p(relative),
    kind: "file",
    mtimeMs: BASE + minutesAfterBase * 60_000,
    ...(location ? { worktreeRoot: location.worktreeRoot } : {}),
    entryIndex: 0,
    source: "catalog",
  });
}

const build = () =>
  new SearchIndex({ items, locations, worktrees: [], folders: [], builtMs: BASE, configFingerprint: "fp" });
const byPath = (index: SearchIndex, relative: string) => index.views.find((v) => v.item.path === p(relative))!;
const searchPaths = (index: SearchIndex, query: string) => index.search(query).map((v) => v.item.path);

describe("titles", () => {
  it("keeps the plain file name when it is unique", () => {
    file("src/foo/Foo.sln", repo("src/foo", "foo", "main", "main"));
    expect(build().views.map((v) => v.title)).toEqual(["Foo.sln"]);
  });

  it("adds the short branch, or main, to duplicate names", () => {
    file("src/foo/Foo.sln", repo("src/foo", "foo", "main", "develop"));
    file(
      "src/foo/.claude/worktrees/elated-x/Foo.sln",
      repo("src/foo/.claude/worktrees/elated-x", "foo", "linked", "pr/alice/main/fasterSearch"),
    );
    file("work/foo-wt/115/Foo.sln", repo("work/foo-wt/115", "foo", "linked", "squad/115-error-format"));
    file("src/foo-det/Foo.sln", repo("src/foo-det", "foo", "linked"));

    const index = build();

    expect(byPath(index, "src/foo/Foo.sln").title).toBe("Foo.sln · main");
    expect(byPath(index, "src/foo/.claude/worktrees/elated-x/Foo.sln").title).toBe("Foo.sln · fasterSearch");
    expect(byPath(index, "work/foo-wt/115/Foo.sln").title).toBe("Foo.sln · 115-error-format");
    expect(byPath(index, "src/foo-det/Foo.sln").title).toBe("Foo.sln · detached @ abc1234");
  });

  it("refines colliding labels with the repo, then the worktree, then the folder", () => {
    file("src/a/Build.sln", repo("src/a", "a", "main", "main"));
    file("src/b/Build.sln", repo("src/b", "b", "main", "main"));
    const wt1 = repo("src/c-wt/one", "c", "linked", "team/fix");
    const wt2 = repo("src/c-wt/two", "c", "linked", "other/fix");
    file("src/c-wt/one/Build.sln", wt1);
    file("src/c-wt/two/Build.sln", wt2);
    file("src/c-wt/two/tools/Build.sln", wt2);

    const index = build();

    expect(byPath(index, "src/a/Build.sln").title).toBe("Build.sln · a · main");
    expect(byPath(index, "src/b/Build.sln").title).toBe("Build.sln · b · main");
    expect(byPath(index, "src/c-wt/one/Build.sln").title).toBe("Build.sln · fix · one");
    expect(byPath(index, "src/c-wt/two/Build.sln").title).toBe("Build.sln · fix · two");
    expect(byPath(index, "src/c-wt/two/tools/Build.sln").title).toBe("Build.sln · fix · two · tools");
  });

  it("uses the parent folder for duplicate names outside git", () => {
    file("tools/alpha/Setup.sln");
    file("tools/beta/Setup.sln");
    const index = build();
    expect(byPath(index, "tools/alpha/Setup.sln").title).toBe("Setup.sln · alpha");
    expect(byPath(index, "tools/beta/Setup.sln").title).toBe("Setup.sln · beta");
  });

  it("falls back to the grandparent when parent folders share a name outside git", () => {
    file("a/alpha/Setup.sln");
    file("b/alpha/Setup.sln");
    const index = build();
    expect(byPath(index, "a/alpha/Setup.sln").title).toBe("Setup.sln · alpha · a");
    expect(byPath(index, "b/alpha/Setup.sln").title).toBe("Setup.sln · alpha · b");
  });

  it.each([
    ["pr/alice/main/fasterSearch", "fasterSearch"],
    ["main", "main"],
    ["claude/brave-turing-1a2b3c", "brave-turing-1a2b3c"],
    ["trailing/", "trailing/"],
  ])("shortens branch %s to its last segment", (branch, expected) => {
    expect(shortBranch(branch)).toBe(expected);
  });
});

describe("subtitles and tags", () => {
  it("describe the location", () => {
    file("src/foo/src/Foo.sln", repo("src/foo", "foo", "main", "main"));
    file("src/foo-wt/feature-x/Foo2.sln", repo("src/foo-wt/feature-x", "foo", "linked", "feature-x"));
    file("src/parent/libs/lib/Lib.sln", repo("src/parent/libs/lib", "lib", "main", "main", "parent"));
    file("tools/Plain.sln");

    const index = build();

    const main = byPath(index, "src/foo/src/Foo.sln");
    expect(main.subtitle).toBe(`foo · main · ${p("src/foo/src")}`);
    expect([main.branch, main.locationTag]).toEqual(["main", "main"]);
    const linked = byPath(index, "src/foo-wt/feature-x/Foo2.sln");
    expect(linked.subtitle).toBe(`foo · feature-x · feature-x · ${p("src/foo-wt/feature-x")}`);
    expect([linked.branch, linked.locationTag]).toEqual(["feature-x", "worktree"]);
    expect(byPath(index, "src/parent/libs/lib/Lib.sln").subtitle).toBe(
      `lib (submodule of parent) · main · ${p("src/parent/libs/lib")}`,
    );
    const plain = byPath(index, "tools/Plain.sln");
    expect(plain.subtitle).toBe(p("tools"));
    expect([plain.branch, plain.locationTag]).toEqual([undefined, "no git"]);
  });
});

describe("search", () => {
  it("matches every token across name, repo, worktree, branch and folders", () => {
    file("src/foo/Foo.sln", repo("src/foo", "foo", "main", "main"));
    file("src/foo-wt/feature-x/Foo.sln", repo("src/foo-wt/feature-x", "foo", "linked", "feature-x"));
    file("src/foo-wt/other/Foo.sln", repo("src/foo-wt/other", "foo", "linked", "topic/feature-y"));
    file("src/bar/Bar.sln", repo("src/bar", "bar", "main", "main"));

    const index = build();

    expect(searchPaths(index, "foo feature-x")).toEqual([p("src/foo-wt/feature-x/Foo.sln")]);
    expect(searchPaths(index, "FEATURE-Y")).toEqual([p("src/foo-wt/other/Foo.sln")]);
    expect(searchPaths(index, "src bar")).toEqual([p("src/bar/Bar.sln")]);
    expect(searchPaths(index, "foo-wt")).toHaveLength(2);
    expect(searchPaths(index, "foo nothing-matches")).toEqual([]);
  });

  it("orders by last launch, then name match, then modified time", () => {
    const grove = repo("src/grove", "grove", "main", "main");
    file("src/grove/Grove.sln", grove, 1);
    file("src/grove/tools/Tools.sln", grove, 50);
    file("src/grove/old/Old.sln", grove, 10);
    file("src/grove/newest/Newest.sln", grove, 99);
    const history = { lastLaunched: (x: string) => (x === p("src/grove/old/Old.sln") ? BASE + 86_400_000 : undefined) };

    const index = build();

    expect(index.search("grove", history).map((v) => v.item.path)).toEqual([
      p("src/grove/old/Old.sln"),
      p("src/grove/Grove.sln"),
      p("src/grove/newest/Newest.sln"),
      p("src/grove/tools/Tools.sln"),
    ]);
    expect(index.search("", history).map((v) => v.item.path)).toEqual([
      p("src/grove/old/Old.sln"),
      p("src/grove/newest/Newest.sln"),
      p("src/grove/tools/Tools.sln"),
      p("src/grove/Grove.sln"),
    ]);
  });

  it("caps the results", () => {
    for (let i = 0; i < 300; i++) {
      file(`many/${i}/Item${i}.sln`, undefined, i);
    }
    expect(build().search(undefined)).toHaveLength(DEFAULT_MAX_RESULTS);
    expect(build().search("item", undefined, 5)).toHaveLength(5);
  });
});
