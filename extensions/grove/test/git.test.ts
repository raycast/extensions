import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GitClassifier, repoNameFromCommonDir } from "../src/core/git/classifier";
import { branchDisplay, isSubmodule, worktreeName } from "../src/core/git/location";
import { listWorktrees } from "../src/core/git/worktrees";
import { samePath } from "../src/core/paths";
import { gitAtLeast, GitSandbox } from "./helpers/git-sandbox";

let git: GitSandbox;
let classifier: GitClassifier;
beforeEach(() => {
  git = new GitSandbox();
  classifier = new GitClassifier();
});
afterEach(() => git.dispose());

describe("GitClassifier", () => {
  it("reports repo, branch and main for a main checkout", () => {
    const repo = git.initRepo("catalog/foo", "src/Foo.sln");

    const location = classifier.classify(git.path("catalog/foo/src"))!;

    expect(location.worktreeRoot).toBe(repo);
    expect(location.repoName).toBe("foo");
    expect(worktreeName(location)).toBe("foo");
    expect(location.kind).toBe("main");
    expect(location.branch).toBe("main");
    expect(location.detachedSha).toBeUndefined();
    expect(isSubmodule(location)).toBe(false);
    expect(location.commonDir).toBe(path.join(repo, ".git"));
  });

  it("gives a linked worktree the main checkout's repo name and common dir", () => {
    git.initRepo("catalog/foo", "src/Foo.sln");
    git.git("catalog/foo", "worktree", "add", "-q", "../foo-wt/feature-x", "-b", "feature-x");

    const main = classifier.classify(git.path("catalog/foo/src"))!;
    const linked = classifier.classify(git.path("catalog/foo-wt/feature-x/src"))!;

    expect(linked.kind).toBe("linked");
    expect(linked.repoName).toBe("foo");
    expect(worktreeName(linked)).toBe("feature-x");
    expect(linked.branch).toBe("feature-x");
    expect(samePath(linked.commonDir, main.commonDir)).toBe(true);
    expect(samePath(linked.gitDir, main.gitDir)).toBe(false);
  });

  it("classifies a worktree nested inside the main checkout by the nearest .git", () => {
    git.initRepo("foo", "src/Foo.sln");
    git.git(
      "foo",
      "worktree",
      "add",
      "-q",
      ".claude/worktrees/brave-turing-1a2b3c",
      "-b",
      "claude/brave-turing-1a2b3c",
    );

    const nested = classifier.classify(git.path("foo/.claude/worktrees/brave-turing-1a2b3c/src"))!;
    const main = classifier.classify(git.path("foo/src"))!;

    expect(nested.kind).toBe("linked");
    expect(worktreeName(nested)).toBe("brave-turing-1a2b3c");
    expect(nested.branch).toBe("claude/brave-turing-1a2b3c");
    expect(nested.repoName).toBe("foo");
    expect(main.kind).toBe("main");
  });

  it("reports a detached HEAD by its short sha", () => {
    git.initRepo("foo");
    git.git("foo", "worktree", "add", "-q", "--detach", "../det");
    const sha = git.git("foo", "rev-parse", "--short=7", "HEAD");

    const location = classifier.classify(git.path("det"))!;

    expect(location.branch).toBeUndefined();
    expect(location.detachedSha).toBe(sha);
    expect(branchDisplay(location)).toBe(`detached @ ${sha}`);
  });

  it("counts a bare repo's worktree on its HEAD branch as main", () => {
    git.initRepo("origin");
    git.git("", "clone", "-q", "--bare", "origin", "bare.git");
    git.git("bare.git", "worktree", "add", "-q", "../bare-wt/main", "main");
    git.git("bare.git", "worktree", "add", "-q", "../bare-wt/feat", "-b", "feat");

    const main = classifier.classify(git.path("bare-wt/main"))!;
    const feat = classifier.classify(git.path("bare-wt/feat"))!;

    expect(main.repoName).toBe("bare");
    expect(main.kind).toBe("main");
    expect(feat.repoName).toBe("bare");
    expect(feat.kind).toBe("linked");
    expect(feat.branch).toBe("feat");
  });

  it("names a .bare layout's repo after its folder", () => {
    git.initRepo("origin");
    git.git("", "clone", "-q", "--bare", "origin", "proj/.bare");
    git.file("proj/.git", "gitdir: ./.bare\n");
    git.git("proj", "worktree", "add", "-q", "main", "main");
    git.git("proj", "worktree", "add", "-q", "topic", "-b", "topic");

    const main = classifier.classify(git.path("proj/main"))!;
    const topic = classifier.classify(git.path("proj/topic"))!;

    expect(main.repoName).toBe("proj");
    expect(main.kind).toBe("main");
    expect(topic.repoName).toBe("proj");
    expect(topic.kind).toBe("linked");
  });

  it("reports a submodule's own repo and names its parent", () => {
    git.initRepo("lib", "lib.txt");
    git.initRepo("parent");
    git.git("parent", "submodule", "add", "-q", git.path("lib"), "libs/lib");
    git.git("parent", "commit", "-q", "-m", "add submodule");

    const sub = classifier.classify(git.path("parent/libs/lib"))!;
    const parent = classifier.classify(git.path("parent/libs"))!;

    expect(sub.repoName).toBe("lib");
    expect(isSubmodule(sub)).toBe(true);
    expect(sub.parentRepoName).toBe("parent");
    expect(sub.kind).toBe("main");
    expect(sub.commonDir.toLowerCase()).toContain(`${path.sep}modules${path.sep}`);
    expect(parent.repoName).toBe("parent");
    expect(isSubmodule(parent)).toBe(false);
  });

  it("finds no git location for a plain folder", () => {
    git.file("plain/tools/run.ps1");
    expect(classifier.classify(git.path("plain/tools"))).toBeNull();
  });

  it.skipIf(!gitAtLeast(2, 48))("resolves relative gitdir paths", () => {
    git.initRepo("foo");
    git.git("foo", "-c", "worktree.useRelativePaths=true", "worktree", "add", "-q", "../rel", "-b", "rel");
    expect(fs.readFileSync(git.path("rel/.git"), "utf8")).not.toContain(git.root);

    const location = classifier.classify(git.path("rel"))!;

    expect(location.kind).toBe("linked");
    expect(location.repoName).toBe("foo");
    expect(location.branch).toBe("rel");
  });

  it("caches per worktree root, and refresh re-reads HEAD", () => {
    git.initRepo("foo", "a/A.sln", "b/B.sln");

    const first = classifier.classify(git.path("foo/a"));
    const second = classifier.classify(git.path("foo/b"));
    expect(second).toBe(first);

    git.git("foo", "checkout", "-q", "-b", "other");
    expect(classifier.classify(git.path("foo/a"))!.branch).toBe("main");

    expect(classifier.refresh(git.path("foo"))!.branch).toBe("other");
    expect(classifier.classify(git.path("foo/a"))!.branch).toBe("other");
  });

  it("treats a broken .git file as no git", () => {
    git.file("broken/.git", "gitdir: ../does-not-exist/.git/worktrees/x\n");
    git.file("broken/src/Foo.sln");
    expect(classifier.classify(git.path("broken/src"))).toBeNull();
  });

  it.each([
    [["src", "foo", ".git"], "foo"],
    [["src", "foo.git"], "foo"],
    [["src", "foo", ".bare"], "foo"],
    [["src", "foo", ".git", "worktrees", "wt"], "foo"],
    [["src", "plainbare"], "plainbare"],
  ])("takes the repo name from the common dir %j", (segments, expected) => {
    expect(repoNameFromCommonDir(path.join(path.parse(process.cwd()).root, ...segments))).toBe(expected);
  });
});

describe("listWorktrees", () => {
  it("lists the main checkout and linked worktrees inside and outside the repo folder", () => {
    const repo = git.initRepo("catalog/foo");
    git.git("catalog/foo", "worktree", "add", "-q", ".claude/worktrees/nested", "-b", "nested");
    git.git("catalog/foo", "worktree", "add", "-q", "../foo-wt/sibling", "-b", "sibling");
    git.git("catalog/foo", "worktree", "add", "-q", "../../elsewhere/outside", "-b", "outside");

    const worktrees = listWorktrees(path.join(repo, ".git"));

    expect(worktrees[0]).toEqual({ root: repo, isMainCheckout: true, isLocked: false });
    const sorted = (a: string[]) => a.map((p) => p.toLowerCase()).sort();
    expect(sorted(worktrees.slice(1).map((w) => w.root))).toEqual(
      sorted([
        git.path("catalog/foo/.claude/worktrees/nested"),
        git.path("catalog/foo-wt/sibling"),
        git.path("elsewhere/outside"),
      ]),
    );
    expect(worktrees.slice(1).every((w) => !w.isMainCheckout)).toBe(true);
  });

  it("skips prunable worktrees and keeps locked ones", () => {
    const repo = git.initRepo("foo");
    git.git("foo", "worktree", "add", "-q", "../gone", "-b", "gone");
    git.git("foo", "worktree", "add", "-q", "../kept", "-b", "kept");
    git.git("foo", "worktree", "lock", "../kept");
    fs.rmSync(git.path("gone"), { recursive: true, force: true });

    const worktrees = listWorktrees(path.join(repo, ".git"));

    expect(worktrees.some((w) => samePath(w.root, git.path("gone")))).toBe(false);
    const kept = worktrees.filter((w) => samePath(w.root, git.path("kept")));
    expect(kept).toHaveLength(1);
    expect(kept[0].isLocked).toBe(true);
  });

  it.skipIf(!gitAtLeast(2, 48))("finds worktrees recorded with relative paths", () => {
    const repo = git.initRepo("foo");
    git.git("foo", "-c", "worktree.useRelativePaths=true", "worktree", "add", "-q", "../rel", "-b", "rel");

    expect(listWorktrees(path.join(repo, ".git")).some((w) => samePath(w.root, git.path("rel")))).toBe(true);
  });

  it("gives a bare repo no main checkout", () => {
    git.initRepo("origin");
    git.git("", "clone", "-q", "--bare", "origin", "bare.git");
    git.git("bare.git", "worktree", "add", "-q", "../wt/main", "main");

    const worktrees = listWorktrees(git.path("bare.git"));

    expect(worktrees).toHaveLength(1);
    expect(samePath(worktrees[0].root, git.path("wt/main"))).toBe(true);
    expect(worktrees[0].isMainCheckout).toBe(false);
  });

  it("lists just the main checkout of a repo without linked worktrees", () => {
    const repo = git.initRepo("solo");
    expect(listWorktrees(path.join(repo, ".git"))).toEqual([{ root: repo, isMainCheckout: true, isLocked: false }]);
  });
});
