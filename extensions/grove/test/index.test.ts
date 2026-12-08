import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GroveConfig } from "../src/core/config";
import { computeFingerprint, IndexBuilder } from "../src/core/index/builder";
import { checkFreshness, emptyReport, hasChanges } from "../src/core/index/freshness";
import { LaunchHistory } from "../src/core/index/history";
import { refreshIndex } from "../src/core/index/service";
import { IndexSnapshot, locationOf } from "../src/core/index/snapshot";
import { IndexStore } from "../src/core/index/store";
import { pathKey, samePath } from "../src/core/paths";
import { GitSandbox } from "./helpers/git-sandbox";
import { fakeAbsolute, TempDir } from "./helpers/temp";

let git: GitSandbox;
beforeEach(() => {
  git = new GitSandbox();
});
afterEach(() => git.dispose());

function config(patterns = "*.sln", depth = 4): GroveConfig {
  return {
    catalog: [{ path: git.path("catalog"), patterns, depth, folders: "none", exclude: [] }],
    skipFolderNames: ["bin", "obj", ".git"],
    openWith: [],
  };
}

const paths = (snapshot: IndexSnapshot) => snapshot.items.map((i) => i.path.toLowerCase()).sort();
const has = (snapshot: IndexSnapshot, p: string) => snapshot.items.some((i) => samePath(i.path, p));

describe("IndexBuilder", () => {
  it("classifies every item and stamps every worktree", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    git.git("catalog/foo", "worktree", "add", "-q", "../../outside/foo-x", "-b", "feature-x");
    git.file("catalog/plain/Plain.sln");

    const snapshot = await new IndexBuilder(config()).buildFull();

    expect(snapshot.items).toHaveLength(3);
    const outside = snapshot.items.find((i) => samePath(i.path, git.path("outside/foo-x/Foo.sln")))!;
    expect(locationOf(snapshot, outside)?.branch).toBe("feature-x");
    expect(
      locationOf(
        snapshot,
        snapshot.items.find((i) => i.path.endsWith("Plain.sln"))!,
      ),
    ).toBeUndefined();
    expect(snapshot.worktrees).toHaveLength(2);
    expect(snapshot.worktrees.every((w) => w.headMs > 0 && w.indexMs > 0)).toBe(true);
    expect(snapshot.folders.some((f) => f.commonDir === undefined && f.path === git.path("catalog"))).toBe(true);
    expect(snapshot.folders.some((f) => f.commonDir !== undefined)).toBe(true);
    expect(snapshot.builtMs).toBeGreaterThan(0);
  });

  it("adds Visual Studio's recent solutions and their worktree siblings", async () => {
    git.initRepo("catalog/inside", "Inside.sln");
    git.initRepo("elsewhere/app", "src/App.sln");
    git.git("elsewhere/app", "worktree", "add", "-q", "../app-wt/feat", "-b", "feat");
    const recent = [
      git.path("elsewhere/app/src/App.sln"),
      git.path("catalog/inside/Inside.sln"),
      git.path("gone/Gone.sln"),
    ];

    const snapshot = await new IndexBuilder(config(), {
      vsRecent: () => recent.map((p) => ({ path: p, lastAccessedMs: Date.now(), isFavorite: false })),
    }).buildFull();

    const app = snapshot.items.find((i) => samePath(i.path, git.path("elsewhere/app/src/App.sln")))!;
    const sibling = snapshot.items.find((i) => samePath(i.path, git.path("elsewhere/app-wt/feat/src/App.sln")))!;
    expect(app.source).toBe("vsRecent");
    expect(sibling.source).toBe("vsRecent");
    expect(locationOf(snapshot, sibling)?.branch).toBe("feat");
    expect(snapshot.items.find((i) => i.path.endsWith("Inside.sln"))!.source).toBe("catalog");
    expect(snapshot.items.some((i) => i.path.endsWith("Gone.sln"))).toBe(false);
  });

  it("finds no changes when nothing changed on disk", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const snapshot = await new IndexBuilder(config()).buildFull();
    expect(hasChanges(checkFreshness(snapshot))).toBe(false);
  });

  it("picks up a new worktree without a full scan", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const builder = new IndexBuilder(config());
    const before = await builder.buildFull();

    git.git("catalog/foo", "worktree", "add", "-q", "../../far/away", "-b", "far");
    const report = checkFreshness(before);
    const after = await builder.update(before, report);

    expect(report.needsFullRebuild).toBe(false);
    expect(report.added.map((a) => [a.root.toLowerCase(), a.entryIndex])).toEqual([
      [git.path("far/away").toLowerCase(), 0],
    ]);
    expect(has(after, git.path("far/away/Foo.sln"))).toBe(true);
    expect(hasChanges(checkFreshness(after))).toBe(false);
  });

  it("drops a removed worktree's items", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    git.git("catalog/foo", "worktree", "add", "-q", "../foo-x", "-b", "x");
    const builder = new IndexBuilder(config());
    const before = await builder.buildFull();
    expect(has(before, git.path("catalog/foo-x/Foo.sln"))).toBe(true);

    git.git("catalog/foo", "worktree", "remove", "../foo-x");
    const after = await builder.update(before, checkFreshness(before));

    expect(has(after, git.path("catalog/foo-x/Foo.sln"))).toBe(false);
    expect(Object.keys(after.locations).some((k) => k.endsWith("foo-x"))).toBe(false);
  });

  it("updates the location after a branch switch", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const builder = new IndexBuilder(config());
    const before = await builder.buildFull();

    git.git("catalog/foo", "checkout", "-q", "-b", "renamed-branch");
    const report = checkFreshness(before);
    const after = await builder.update(before, report);

    expect(report.headChanged).toEqual([git.path("catalog/foo")]);
    expect(after.locations[pathKey(git.path("catalog/foo"))].branch).toBe("renamed-branch");
  });

  it("rescans just the worktree whose git index changed", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const builder = new IndexBuilder(config());
    const before = await builder.buildFull();

    git.file("catalog/foo/tools/New.sln");
    git.git("catalog/foo", "add", "-A");
    const report = checkFreshness(before);
    const after = await builder.update(before, report);

    expect(report.contentChanged).toEqual([git.path("catalog/foo")]);
    expect(has(after, git.path("catalog/foo/tools/New.sln"))).toBe(true);
  });

  it("rebuilds fully when a folder appears in a catalog folder", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const builder = new IndexBuilder(config());
    const before = await builder.buildFull();

    git.initRepo("catalog/newclone", "New.sln");
    const report = checkFreshness(before);
    const after = await builder.update(before, report);

    expect(report.needsFullRebuild).toBe(true);
    expect(has(after, git.path("catalog/newclone/New.sln"))).toBe(true);
  });

  it("rebuilds fully when the config changed", async () => {
    git.initRepo("catalog/foo", "Foo.sln", "Foo.slnx");
    const before = await new IndexBuilder(config("*.sln")).buildFull();
    expect(before.items).toHaveLength(1);

    const after = await new IndexBuilder(config("*.sln;*.slnx")).update(before, emptyReport());

    expect(after.items).toHaveLength(2);
    expect(after.configFingerprint).not.toBe(before.configFingerprint);
  });

  it("fingerprints configs regardless of case and skip-name order", () => {
    const entry = (p: string, patterns: string) => ({
      path: p,
      patterns,
      depth: 10,
      folders: "repoRoots" as const,
      exclude: [],
    });
    const a = { catalog: [entry("D:\\src", "*.sln")], skipFolderNames: ["bin", "OBJ"], openWith: [] };
    const b = { catalog: [entry("d:\\SRC", "*.SLN")], skipFolderNames: ["obj", "bin"], openWith: [] };

    expect(computeFingerprint(a, true)).toBe(computeFingerprint(b, true));
    expect(computeFingerprint(a, true)).not.toBe(computeFingerprint(a, false));
    expect(computeFingerprint(a, true)).toMatch(/^[0-9A-F]{16}$/);
  });

  it("scans a worktree found only through the worktree list with the entry's patterns", async () => {
    git.initRepo("catalog/foo", "Foo.sln", "Foo.slnx");
    git.git("catalog/foo", "worktree", "add", "-q", "../../outside/wt", "-b", "wt");

    const snapshot = await new IndexBuilder(config("*.slnx")).buildFull();

    expect(paths(snapshot)).toEqual(
      [git.path("catalog/foo/Foo.slnx"), git.path("outside/wt/Foo.slnx")].map((p) => p.toLowerCase()).sort(),
    );
    expect(snapshot.worktrees.every((w) => w.entryIndex === 0)).toBe(true);
    expect(snapshot.locations[pathKey(git.path("outside/wt"))].kind).toBe("linked");
  });
});

describe("IndexStore", () => {
  const sample = (): IndexSnapshot => {
    const root = fakeAbsolute("src", "foo");
    const wt = fakeAbsolute("src", "foo-wt", "x");
    const gitDir = path.join(root, ".git");
    return {
      items: [
        {
          path: path.join(root, "Foo.sln"),
          kind: "file",
          mtimeMs: 1764237600000.123,
          worktreeRoot: root,
          entryIndex: 0,
          source: "catalog",
        },
        { path: wt, kind: "folder", mtimeMs: 1764237600000, worktreeRoot: wt, entryIndex: 0, source: "catalog" },
        { path: fakeAbsolute("plain", "Plain.sln"), kind: "file", mtimeMs: 1, entryIndex: -1, source: "vsRecent" },
      ],
      locations: {
        [pathKey(root)]: {
          worktreeRoot: root,
          gitDir,
          commonDir: gitDir,
          repoName: "foo",
          kind: "main",
          branch: "main",
        },
        [pathKey(wt)]: {
          worktreeRoot: wt,
          gitDir: path.join(gitDir, "worktrees", "x"),
          commonDir: gitDir,
          repoName: "foo",
          kind: "linked",
          detachedSha: "1a2b3c4",
          parentRepoName: "parent",
        },
      },
      worktrees: [{ root, entryIndex: 0, headMs: 1764237600000, indexMs: 1764237660000 }],
      folders: [
        { path: fakeAbsolute("src"), mtimeMs: 1764237600000 },
        { path: path.join(gitDir, "worktrees"), mtimeMs: 0, commonDir: gitDir },
      ],
      builtMs: 1764237600000,
      configFingerprint: "ABCDEF0123456789",
    };
  };
  const temps: TempDir[] = [];
  afterEach(() => temps.splice(0).forEach((t) => t.dispose()));
  const temp = () => {
    const t = new TempDir();
    temps.push(t);
    return t;
  };

  it("round-trips a snapshot", () => {
    const store = new IndexStore(temp().path);
    store.save(sample());
    expect(store.load()).toEqual(sample());
  });

  it("writes compact JSON without derived values", () => {
    const store = new IndexStore(temp().path);
    store.save(sample());
    const json = fs.readFileSync(store.filePath, "utf8");
    expect(json).not.toContain("\n");
    expect(json).toContain('"kind":"folder"');
    expect(json).toContain('"version":1');
    expect(json).not.toContain('"name"');
  });

  it("loads a missing, corrupt or old cache as null", () => {
    const store = new IndexStore(temp().path);
    expect(store.load()).toBeNull();
    fs.writeFileSync(store.filePath, "{ not json");
    expect(store.load()).toBeNull();
    fs.writeFileSync(store.filePath, '{ "version": 0, "items": [] }');
    expect(store.load()).toBeNull();
  });

  it("lets one scan hold the lock at a time and takes over one that stopped", () => {
    const dir = temp().path;
    const store = new IndexStore(dir);
    const release = store.tryLock()!;
    expect(release).toBeTypeOf("function");
    expect(store.tryLock()).toBeNull();
    expect(store.isLocked()).toBe(true);
    release();
    expect(store.isLocked()).toBe(false);
    expect(store.tryLock()).toBeTypeOf("function");

    // Not touched for a minute: the scan that held it was stopped.
    const minuteAgo = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(dir, "scan.lock"), minuteAgo, minuteAgo);
    expect(store.isLocked()).toBe(false);
    expect(store.tryLock()).toBeTypeOf("function");
  });

  it("keeps a running scan's lock fresh", async () => {
    const store = new IndexStore(temp().path);
    const release = store.tryLock(200, 20)!;

    await new Promise((r) => setTimeout(r, 500));

    expect(store.isLocked(200)).toBe(true);
    expect(store.tryLock(200)).toBeNull();
    release();
    expect(store.isLocked(200)).toBe(false);
  });
});

describe("LaunchHistory", () => {
  it("persists launches and looks them up case-insensitively", () => {
    const t = new TempDir();
    try {
      const when = Date.UTC(2026, 10, 27, 12);
      const foo = fakeAbsolute("src", "foo", "Foo.sln");
      const history = new LaunchHistory(t.path).load();
      history.record(foo, when);
      history.record(fakeAbsolute("src", "bar", "Bar.sln"), when + 5 * 60_000);

      const reloaded = new LaunchHistory(t.path).load();

      expect(reloaded.lastLaunched(foo.toUpperCase())).toBe(when);
      expect(reloaded.lastLaunched(fakeAbsolute("src", "bar", "Bar.sln"))).toBe(when + 5 * 60_000);
      expect(reloaded.lastLaunched(fakeAbsolute("nope.sln"))).toBeUndefined();
      expect(JSON.parse(fs.readFileSync(reloaded.filePath, "utf8")).lastLaunchedUtc[foo]).toBe(
        "2026-11-27T12:00:00.000Z",
      );
    } finally {
      t.dispose();
    }
  });

  it("reads the C# version's history file", () => {
    const t = new TempDir();
    try {
      const p = fakeAbsolute("src", "App", "App.slnx");
      t.file("history.json", JSON.stringify({ lastLaunchedUtc: { [p]: "2026-11-27T14:21:13.0036124Z" } }));
      expect(new LaunchHistory(t.path).load().lastLaunched(p)).toBe(Date.parse("2026-11-27T14:21:13.003Z"));
    } finally {
      t.dispose();
    }
  });
});

describe("refreshIndex", () => {
  const writeConfig = (dataDir: string, patterns: string) =>
    fs.writeFileSync(
      path.join(dataDir, "grove.json"),
      JSON.stringify({ catalog: [{ path: git.path("catalog"), patterns, depth: 4, folders: "none" }] }),
    );
  const quick = (dataDir: string, now?: number) =>
    refreshIndex(dataDir, { mode: "quick", includeVsRecent: false, ...(now !== undefined ? { now } : {}) });
  const full = (dataDir: string) => refreshIndex(dataDir, { mode: "full", includeVsRecent: false });

  it("leaves the first scan to a full refresh, then only checks freshness", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const dataDir = git.dir("data");
    writeConfig(dataDir, "*.sln");

    const before = await quick(dataDir);
    const first = await full(dataDir);
    const after = await quick(dataDir);

    expect([before.action, before.fullScanDue, before.snapshot]).toEqual(["unchanged", true, null]);
    expect(first.action).toBe("full");
    expect(first.snapshot!.items).toHaveLength(1);
    expect(new IndexStore(dataDir).load()).toEqual(first.snapshot);
    expect([after.action, after.fullScanDue]).toEqual(["unchanged", false]);
  });

  it("picks up a new worktree on the next quick refresh", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const dataDir = git.dir("data");
    writeConfig(dataDir, "*.sln");
    await full(dataDir);

    git.git("catalog/foo", "worktree", "add", "-q", "../../far/wt", "-b", "wt");
    const result = await quick(dataDir);

    expect(result.action).toBe("updated");
    expect(has(result.snapshot!, git.path("far/wt/Foo.sln"))).toBe(true);
    expect(new IndexStore(dataDir).load()).toEqual(result.snapshot);
  });

  it("updates the worktrees first when a full scan is due, and keeps that due", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const dataDir = git.dir("data");
    writeConfig(dataDir, "*.sln");
    const first = await full(dataDir);

    git.git("catalog/foo", "worktree", "add", "-q", "../../far/wt", "-b", "wt");
    const later = Date.now() + 7 * 60 * 60_000;
    const updated = await quick(dataDir, later);
    const again = await quick(dataDir, later);

    expect([updated.action, updated.fullScanDue]).toEqual(["updated", true]);
    expect(has(updated.snapshot!, git.path("far/wt/Foo.sln"))).toBe(true);
    // An update is not a full scan: the six hours still count from the full one.
    expect(updated.snapshot!.fullScanMs).toBe(first.snapshot!.fullScanMs);
    expect([again.action, again.fullScanDue]).toEqual(["unchanged", true]);
  });

  it("asks for a full scan when a clone appears in a catalog folder", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const dataDir = git.dir("data");
    writeConfig(dataDir, "*.sln");
    const first = await full(dataDir);

    git.initRepo("catalog/bar", "Bar.sln");
    const result = await quick(dataDir);

    expect([result.action, result.fullScanDue]).toEqual(["unchanged", true]);
    expect(result.snapshot).toEqual(first.snapshot);
    expect(has((await full(dataDir)).snapshot!, git.path("catalog/bar/Bar.sln"))).toBe(true);
  });

  it("asks for a full scan with the new patterns after grove.json changes", async () => {
    git.initRepo("catalog/foo", "Foo.sln", "Foo.slnx");
    const dataDir = git.dir("data");
    writeConfig(dataDir, "*.sln");
    await full(dataDir);

    writeConfig(dataDir, "*.sln;*.slnx");
    const result = await quick(dataDir);

    expect([result.action, result.fullScanDue]).toEqual(["unchanged", true]);
    expect((await full(dataDir)).snapshot!.items).toHaveLength(2);
  });

  it("keeps the saved index and reports the problem when grove.json is broken", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const dataDir = git.dir("data");
    writeConfig(dataDir, "*.sln");
    const good = await full(dataDir);

    fs.writeFileSync(path.join(dataDir, "grove.json"), "{ broken");
    const result = await quick(dataDir);

    expect(result.action).toBe("noConfig");
    expect(result.problems[0]).toMatch(/^grove.json line 1, column 3:/);
    expect(result.snapshot).toEqual(good.snapshot);
  });

  it("leaves a full scan to the command holding the lock", async () => {
    git.initRepo("catalog/foo", "Foo.sln");
    const dataDir = git.dir("data");
    writeConfig(dataDir, "*.sln");
    const release = new IndexStore(dataDir).tryLock()!;

    const result = await full(dataDir);
    release();

    expect(result.action).toBe("locked");
    expect(result.snapshot).toBeNull();
  });
});
