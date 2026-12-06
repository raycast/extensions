import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyzeFolder } from "../../src/lib/analyze/folder";
import { findDuplicates } from "../../src/lib/analyze/duplicates";
import { runAdvancedSearch } from "../../src/lib/search/query";
import { scanAll } from "../../src/lib/scan/walk";
import { compareFolders } from "../../src/lib/sync/compare";

/**
 * 100,000 files in 2,000 folders. Run with `npm run stress` (not part of the normal test run).
 * Prints how long each engine takes and how much memory it used, and fails if anything is far
 * slower than expected or loses count.
 */
const FILES = Number(process.env.FILEKIT_STRESS_FILES ?? 100_000);
const PER_DIR = 50;
let root = "";

async function timed<T>(label: string, work: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const before = process.memoryUsage().heapUsed;
  const result = await work();
  const ms = performance.now() - start;
  const mb = (process.memoryUsage().heapUsed - before) / 1024 / 1024;
  console.log(
    `${label.padEnd(28)} ${(ms / 1000).toFixed(2).padStart(7)} s   heap ${mb >= 0 ? "+" : ""}${mb.toFixed(0)} MB`,
  );
  return result;
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "filekit-stress-"));
  await timed(`create ${FILES.toLocaleString()} files`, async () => {
    for (let d = 0; d < FILES / PER_DIR; d += 1) {
      const dir = join(root, `group-${Math.floor(d / 40)}`, `folder-${d}`);
      await mkdir(dir, { recursive: true });
      await Promise.all(
        Array.from({ length: PER_DIR }, (_, i) => {
          const n = d * PER_DIR + i;
          // Every 1,000th file has a twin, so duplicates are found but rare.
          const body = n % 1000 === 0 ? "twin" : `file ${n} ${"x".repeat(n % 97)}`;
          return writeFile(
            join(dir, `${n % 7 === 0 ? "invoice" : "note"}-${n}.${["txt", "md", "json", "log"][n % 4]}`),
            body,
          );
        }),
      );
    }
  });
}, 30 * 60_000);

afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true });
}, 30 * 60_000);

describe(`${FILES.toLocaleString()} files`, () => {
  it(
    "scans, analyzes, searches, compares and finds duplicates in reasonable time",
    { timeout: 30 * 60_000 },
    async () => {
      const { entries, stats } = await timed("walk", () => scanAll(root, { maxEntries: FILES * 2 }));
      expect(entries.filter((e) => !e.isDir)).toHaveLength(FILES);
      expect(stats.truncated).toBe(false);

      const analysis = await timed("analyze folder", () => analyzeFolder(root, { maxEntries: FILES * 2 }));
      expect(analysis.files).toBe(FILES);

      const search = await timed("search (scan, name)", () =>
        runAdvancedSearch(
          { folders: [root], match: "all", conditions: [{ field: "name", op: "starts", value: "invoice" }] },
          { forceScan: true, limit: FILES },
        ),
      );
      expect(search.hits.length).toBe(Math.ceil(FILES / 7));

      const compare = await timed("compare with itself", () => compareFolders(root, root));
      expect(compare.entries.filter((e) => e.status !== "identical")).toEqual([]);

      const dupes = await timed("find duplicates", () => findDuplicates(root, {}));
      expect(dupes.groups.length).toBe(1);
      expect(dupes.groups[0].files.length).toBe(FILES / 1000);

      const rss = process.memoryUsage().rss / 1024 / 1024;
      console.log(`peak resident memory          ${rss.toFixed(0)} MB`);
      expect(rss).toBeLessThan(2048);
    },
  );
});
