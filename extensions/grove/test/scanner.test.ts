import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CatalogEntry, FolderResults } from "../src/core/config";
import { GitClassifier } from "../src/core/git/classifier";
import { samePath } from "../src/core/paths";
import { CatalogScanner, ScanResult } from "../src/core/scanner";
import { GitSandbox } from "./helpers/git-sandbox";

const DEFAULT_SKIP = ["bin", "obj", "node_modules", ".git", ".vs", "packages"];

let git: GitSandbox;
beforeEach(() => {
  git = new GitSandbox();
});
afterEach(() => git.dispose());

/**
 * catalog/foo                      main checkout
 * catalog/foo/.claude/worktrees/x  nested linked worktree (level 3 from foo; depth restarts there)
 * catalog/foo-wt/y                 sibling linked worktree inside the catalog
 * elsewhere/foo-outside            linked worktree outside the catalog
 * catalog/plain                    no git
 * scripts                          second entry: *.ps1, depth 1
 */
function buildStandardLayout() {
  git.initRepo(
    "catalog/foo",
    "src/Foo.sln",
    "src/deeper/Mid.slnx",
    "deep/a/b/c/TooDeep.sln",
    "bin/Debug/Skipped.sln",
    "tools/run.ps1",
  );
  git.git("catalog/foo", "worktree", "add", "-q", ".claude/worktrees/x", "-b", "claude/x");
  git.git("catalog/foo", "worktree", "add", "-q", "../foo-wt/y", "-b", "feature-y");
  git.git("catalog/foo", "worktree", "add", "-q", "../../elsewhere/foo-outside", "-b", "outside");

  git.file("catalog/plain/Plain.sln");
  git.file("catalog/plain/node_modules/pkg/Bad.sln");
  git.file("catalog/plain/notes.txt");

  git.file("scripts/a.ps1");
  git.file("scripts/sub/b.ps1");
  git.file("scripts/sub/deeper/c.ps1");
  git.file("scripts/readme.sln");
}

function scan(...entries: CatalogEntry[]): Promise<ScanResult> {
  return new CatalogScanner(new GitClassifier(), DEFAULT_SKIP).scan(entries);
}

function entry(
  relative: string,
  patterns: string,
  depth: number,
  folders: FolderResults = "none",
  ...exclude: string[]
) {
  return { path: git.path(relative), patterns, depth, folders, exclude: exclude.map((e) => git.path(e)) };
}

/** Sandbox-relative paths with '/' separators, sorted case-insensitively. */
function relative(paths: string[]): string[] {
  return paths
    .map((p) => path.relative(git.root, p).split(path.sep).join("/"))
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

const files = (result: ScanResult) => relative(result.items.filter((i) => i.kind === "file").map((i) => i.path));
const folders = (result: ScanResult) => relative(result.items.filter((i) => i.kind === "folder").map((i) => i.path));
const sorted = (paths: string[]) => [...paths].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

describe("CatalogScanner", () => {
  it("applies each entry's own patterns and depth", async () => {
    buildStandardLayout();

    const result = await scan(entry("catalog", "*.sln;*.slnx", 3), entry("scripts", "*.ps1", 1));

    expect(files(result)).toEqual(
      sorted([
        "catalog/foo-wt/y/src/deeper/Mid.slnx",
        "catalog/foo-wt/y/src/Foo.sln",
        "catalog/foo/.claude/worktrees/x/src/deeper/Mid.slnx",
        "catalog/foo/.claude/worktrees/x/src/Foo.sln",
        "catalog/foo/src/deeper/Mid.slnx",
        "catalog/foo/src/Foo.sln",
        "catalog/plain/Plain.sln",
        "elsewhere/foo-outside/src/deeper/Mid.slnx",
        "elsewhere/foo-outside/src/Foo.sln",
        "scripts/a.ps1",
        "scripts/sub/b.ps1",
      ]),
    );
  });

  it("never enters skipped folder names", async () => {
    buildStandardLayout();

    const found = files(await scan(entry("catalog", "*.sln", 10)));

    expect(found.some((f) => f.includes("/bin/"))).toBe(false);
    expect(found.some((f) => f.includes("/node_modules/"))).toBe(false);
    expect(found).toContain("catalog/foo/deep/a/b/c/TooDeep.sln");
  });

  it("restarts the depth count at a nested worktree root", async () => {
    git.initRepo("repo", "one/two/Two.sln");
    git.git("repo", "worktree", "add", "-q", ".claude/worktrees/wt", "-b", "wt");

    // From repo: .claude(1)/worktrees(2)/wt(3): the worktree root is just within depth 3, and
    // one/two/Two.sln is at level 2 from it (level 5 from repo).
    const found = files(await scan(entry("repo", "*.sln", 3)));

    expect(found).toContain("repo/.claude/worktrees/wt/one/two/Two.sln");
    expect(found).toContain("repo/one/two/Two.sln");
  });

  it("finds a worktree beyond the depth limit through the worktree list", async () => {
    git.initRepo("repo", "Top.sln");
    git.git("repo", "worktree", "add", "-q", "very/deep/nest/of/worktrees/wt", "-b", "wt");

    expect(files(await scan(entry("repo", "*.sln", 1)))).toContain("repo/very/deep/nest/of/worktrees/wt/Top.sln");
  });

  it("remembers each item's worktree root", async () => {
    buildStandardLayout();

    const result = await scan(entry("catalog", "*.sln", 3));
    const rootOf = (rel: string) => result.items.find((i) => samePath(i.path, git.path(rel)))!.worktreeRoot;

    expect(rootOf("catalog/foo/src/Foo.sln")).toBe(git.path("catalog/foo"));
    expect(rootOf("catalog/foo/.claude/worktrees/x/src/Foo.sln")).toBe(git.path("catalog/foo/.claude/worktrees/x"));
    expect(samePath(rootOf("elsewhere/foo-outside/src/Foo.sln")!, git.path("elsewhere/foo-outside"))).toBe(true);
    expect(rootOf("catalog/plain/Plain.sln")).toBeUndefined();
    expect(result.roots).toHaveLength(4);
  });

  it("finds each item once when the catalog folder is reached through a link", async () => {
    buildStandardLayout();
    // Git records worktree locations with links resolved. A junction needs no admin rights on Windows.
    fs.symlinkSync(git.path("catalog"), git.path("linked"), process.platform === "win32" ? "junction" : "dir");

    const result = await scan(entry("linked", "*.sln", 3, "none", "linked/plain"));

    expect(files(result)).toEqual(
      sorted([
        "catalog/foo-wt/y/src/Foo.sln",
        "catalog/foo/.claude/worktrees/x/src/Foo.sln",
        "catalog/foo/src/Foo.sln",
        "elsewhere/foo-outside/src/Foo.sln",
      ]),
    );
    expect(result.roots).toHaveLength(4);
  });

  it("lists repo roots as folder results", async () => {
    buildStandardLayout();

    expect(folders(await scan(entry("catalog", "*.sln", 3, "repoRoots")))).toEqual(
      sorted(["catalog/foo", "catalog/foo-wt/y", "catalog/foo/.claude/worktrees/x", "elsewhere/foo-outside"]),
    );
  });

  it("lists every folder walked in all-folders mode, except the start folder", async () => {
    git.file("tree/a/b/file.txt");

    expect(folders(await scan(entry("tree", "*.none", 5, "all")))).toEqual(["tree/a", "tree/a/b"]);
  });

  it("leaves out excluded paths even when reached through the worktree list", async () => {
    buildStandardLayout();

    const found = files(await scan(entry("catalog", "*.sln", 3, "none", "catalog/foo-wt", "elsewhere")));

    expect(found.some((f) => f.startsWith("catalog/foo-wt"))).toBe(false);
    expect(found.some((f) => f.startsWith("elsewhere"))).toBe(false);
    expect(found).toContain("catalog/foo/src/Foo.sln");
  });

  it("reports each file once when entries overlap, and the first entry keeps it", async () => {
    buildStandardLayout();

    const result = await scan(entry("catalog", "*.sln", 3), entry("catalog/foo", "*.sln", 3));

    const keys = result.items.map((i) => i.path.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
    expect(result.items.every((i) => i.entryIndex === 0)).toBe(true);
  });

  it("brings in a bare repo's worktree outside the catalog", async () => {
    git.initRepo("origin", "App.sln");
    git.git("", "clone", "-q", "--bare", "origin", "bare.git");
    git.git("bare.git", "worktree", "add", "-q", "../catalog/app-main", "main");
    git.git("bare.git", "worktree", "add", "-q", "../outside/app-feat", "-b", "feat");

    expect(files(await scan(entry("catalog", "*.sln", 2)))).toEqual([
      "catalog/app-main/App.sln",
      "outside/app-feat/App.sln",
    ]);
  });

  it("gives submodule files the submodule's root", async () => {
    git.initRepo("lib", "Lib.sln");
    git.initRepo("catalog/parent", "Parent.sln");
    git.git("catalog/parent", "submodule", "add", "-q", git.path("lib"), "libs/lib");
    git.git("catalog/parent", "commit", "-q", "-m", "add submodule");

    const result = await scan(entry("catalog", "*.sln", 4));

    const lib = result.items.find((i) => i.path.endsWith("Lib.sln"))!;
    expect(lib.worktreeRoot).toBe(git.path("catalog/parent/libs/lib"));
    expect(result.items.some((i) => i.path.endsWith("Parent.sln"))).toBe(true);
  });

  it("walks hidden folders", async () => {
    git.file("tree/.hidden/Hidden.sln");

    expect(files(await scan(entry("tree", "*.sln", 2)))).toEqual(["tree/.hidden/Hidden.sln"]);
  });

  it("reports a missing catalog folder instead of throwing", async () => {
    const result = await scan(entry("does-not-exist", "*.sln", 3));

    expect(result.items).toEqual([]);
    expect(result.missingPaths).toEqual([git.path("does-not-exist")]);
  });

  it("records modification times", async () => {
    git.file("tree/A.sln");
    const before = Date.now();

    const [item] = (await scan(entry("tree", "*.sln", 1))).items;

    expect(item.mtimeMs).toBeGreaterThan(before - 60_000);
    expect(item.mtimeMs).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it("re-walks a single worktree", async () => {
    buildStandardLayout();
    const scanner = new CatalogScanner(new GitClassifier(), DEFAULT_SKIP);

    const result = await scanner.scanWorktree(git.path("catalog/foo-wt/y"), entry("catalog", "*.sln", 3), 0);

    expect(files(result)).toEqual(["catalog/foo-wt/y/src/Foo.sln"]);
  });

  it("stops when cancelled", async () => {
    buildStandardLayout();
    const controller = new AbortController();
    controller.abort();
    const scanner = new CatalogScanner(new GitClassifier(), DEFAULT_SKIP, { signal: controller.signal });

    await expect(scanner.scan([entry("catalog", "*.sln", 3)])).rejects.toThrow();
  });
});
