import * as fs from "node:fs";
import { describe, expect, it } from "vitest";
import { GitClassifier } from "../src/core/git/classifier";
import { IndexBuilder } from "../src/core/index/builder";
import { checkFreshness, hasChanges } from "../src/core/index/freshness";
import { IndexStore } from "../src/core/index/store";
import { readVsRecent } from "../src/core/vs/recent";
import { TempDir } from "./helpers/temp";
import { normalize } from "../src/core/paths";
import { CatalogScanner } from "../src/core/scanner";
import { SearchIndex } from "../src/core/search";

/**
 * Opt-in timings against a real catalog folder:
 *   GROVE_BENCH_ROOT=D:\src npx vitest run test/benchmark.test.ts
 * Optional: GROVE_BENCH_DEPTH (default 10), GROVE_BENCH_PATTERNS (default "*.sln;*.slnx").
 */
const root = process.env.GROVE_BENCH_ROOT;
const depth = Number(process.env.GROVE_BENCH_DEPTH ?? 10);
const patterns = process.env.GROVE_BENCH_PATTERNS ?? "*.sln;*.slnx";
const skip = ["bin", "obj", "node_modules", ".git", ".vs", "packages"];

describe.runIf(root)("benchmark on a real catalog", () => {
  const entry = () => ({ path: normalize(root!), patterns, depth, folders: "repoRoots" as const, exclude: [] });

  it.each([4, 16, 64])("full scan with %i folder reads in flight", { timeout: 600_000 }, async (concurrency) => {
    const result = await new CatalogScanner(new GitClassifier(), skip, { concurrency }).scan([entry()]);
    console.log(
      `concurrency ${concurrency}: ${result.directoriesVisited.toLocaleString()} folders, ` +
        `${result.itemsByKey.size.toLocaleString()} items, ${result.rootsByKey.size} worktree roots ` +
        `in ${(result.elapsedMs / 1000).toFixed(1)} s`,
    );
    expect(result.itemsByKey.size).toBeGreaterThan(0);
  });

  it("index: build, save, load and freshness check", { timeout: 600_000 }, async () => {
    const temp = new TempDir();
    try {
      const config = { catalog: [entry()], skipFolderNames: skip, openWith: [] };
      const builder = new IndexBuilder(config, process.platform === "win32" ? { vsRecent: () => readVsRecent() } : {});
      let t = performance.now();
      const snapshot = await builder.buildFull();
      const buildMs = performance.now() - t;

      const store = new IndexStore(temp.path);
      t = performance.now();
      store.save(snapshot);
      const saveMs = performance.now() - t;
      t = performance.now();
      const loaded = store.load()!;
      const loadMs = performance.now() - t;
      t = performance.now();
      const report = checkFreshness(loaded);
      const checkMs = performance.now() - t;

      console.log(
        `index: ${snapshot.items.length.toLocaleString()} items, ${snapshot.worktrees.length} worktrees, ` +
          `${snapshot.folders.length} folder stamps; build ${(buildMs / 1000).toFixed(1)} s, ` +
          `save ${saveMs.toFixed(0)} ms, load ${loadMs.toFixed(0)} ms ` +
          `(${(fs.statSync(store.filePath).size / 1e6).toFixed(1)} MB), freshness check ${checkMs.toFixed(1)} ms`,
      );
      expect(hasChanges(report)).toBe(false);

      t = performance.now();
      const index = new SearchIndex(loaded);
      const presentMs = performance.now() - t;
      const queries = ["s", "so", "sol", "solu", "sln main", "a b", "worktree feature", "zzzz-no-match"];
      const times = queries.map((q) => {
        const start = performance.now();
        index.search(q);
        return performance.now() - start;
      });
      console.log(
        `search: present ${presentMs.toFixed(0)} ms; per query ${Math.min(...times).toFixed(1)}–${Math.max(...times).toFixed(1)} ms`,
      );
    } finally {
      temp.dispose();
    }
  });
});
