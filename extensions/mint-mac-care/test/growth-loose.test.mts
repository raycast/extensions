// Show Disk Growth, review 12-03 C-F7: growth from loose files in a container folder lands in a bucket.

import assert from "node:assert/strict";
import test from "node:test";
import { growthModel } from "../src/growth-parts.ts";
import type { ScanRow } from "../src/growth-parts.ts";
import { HOME, MB, at, grew, historyOf, model, row } from "./growth-review-helpers.mts";

const downloads = (home: number, folder: number) => row({ [HOME]: home, [`${HOME}/Downloads`]: folder });

test("a file row counts for its bucket: a 10 GB movie in Downloads is Yours (review 12-03 C-F7)", async () => {
  const history = await historyOf([
    { at: at(0), key: true, u: downloads(50_000, 1_000) },
    { at: at(8), key: false, u: downloads(60_000, 11_000) },
  ]);
  const rows: ScanRow[] = [
    { path: `${HOME}/Downloads/Trip.mov`, bucket: "yours", title: "Trip.mov", chip: "Large file", bytes: 10_000 * MB },
  ];
  const m = model(history, rows);
  assert.deepEqual(grew(m), { optimizable: [], safeToClean: [], yours: [["Trip.mov", 10_000, false]], keep: [] });
  const movie = m.buckets.find((bucket) => bucket.key === "yours")!.parts[0];
  assert.equal(movie.path, `${HOME}/Downloads/Trip.mov`);
  assert.equal(movie.subtitle, "Large file");
  assert.equal(Math.round(movie.now / MB), 10_000);
  assert.equal(Math.round((movie.points.at(-1)![1] ?? 0) / MB), 10_000, "its line ends at its size");
  assert.equal(movie.points[0][1], 0, "and starts where Downloads' loose files started");
});

test("what a container grew outside its folders and rows is a part of its own, in Keep (review 12-03 C-F7)", async () => {
  const history = await historyOf([
    { at: at(0), key: true, u: downloads(50_000, 1_000) },
    // 10 GB of loose files in Downloads, and 5 GB of loose files in the home folder itself.
    { at: at(8), key: false, u: downloads(65_000, 11_000) },
  ]);
  const m = model(history);
  assert.deepEqual(grew(m).keep, [
    ["Downloads", 10_000, false],
    ["fixture", 5_000, false],
  ]);
  const own = m.buckets.find((bucket) => bucket.key === "keep")!.parts[1];
  assert.equal(Math.round((own.points.at(-1)![1] ?? 0) / MB), 65_000 - 11_000, "its line leaves out its folders");
});

test("a file row takes no more than its size of the folder's loose growth (review 12-03 C-F7)", async () => {
  const history = await historyOf([
    { at: at(0), key: true, u: downloads(50_000, 1_000) },
    { at: at(8), key: false, u: downloads(64_000, 15_000) },
  ]);
  const rows: ScanRow[] = [
    { path: `${HOME}/Downloads/Trip.mov`, bucket: "yours", title: "Trip.mov", bytes: 10_000 * MB },
  ];
  const m = model(history, rows);
  assert.deepEqual(grew(m).yours, [["Trip.mov", 10_000, false]]);
  assert.deepEqual(grew(m).keep, [["Downloads", 4_000, false]]);
});

test("an app part by part lists its file rows with what they grew (review 12-03 C-F7)", async () => {
  const D = `${HOME}/Library/Application Support/Recorder`;
  const history = await historyOf([
    { at: at(0), key: true, u: row({ [HOME]: 10_000, [D]: 1_000 }) },
    { at: at(8), key: false, u: row({ [HOME]: 13_000, [D]: 4_000 }) },
  ]);
  const rows: ScanRow[] = [{ path: `${D}/take-1.mov`, bucket: "yours", title: "take-1.mov", bytes: 3_000 * MB }];
  const atlas = [{ label: "Recorder", path: D, bytes: 4_000 * MB }];
  const { index } = growthModel({ history, rows, atlas, home: HOME, rowsFrom: "mint" });
  const owned = index.ownerParts("Recorder")!;
  assert.deepEqual(
    owned.parts.map((part) => [part.bucket, part.title, part.change === null ? null : Math.round(part.change / MB)]),
    [["yours", "take-1.mov", 3_000]],
  );
});

test("10,000 file rows in a folder of 500 folders: each has its share, in one pass (review 12-03 C-F7 bound)", async () => {
  // Ten times the 977 Yours rows Free Disk lists in its own test; Downloads holds 500 recorded folders beside them.
  const D = `${HOME}/Downloads`;
  const sizes = (grown: number) => {
    const u: Record<string, number> = { [HOME]: 50_000 + grown, [D]: 10_000 + grown };
    for (let i = 0; i < 500; i += 1) u[`${D}/folder-${i}`] = 17;
    return row(u);
  };
  const history = await historyOf([
    { at: at(0), key: true, u: sizes(0) },
    { at: at(8), key: false, u: sizes(20_000) },
  ]);
  const rows: ScanRow[] = Array.from({ length: 10_000 }, (_, i) => ({
    path: `${D}/clip-${i}.mov`,
    bucket: "yours" as const,
    title: `clip-${i}.mov`,
    bytes: i < 100 ? 150 * MB : 100_000,
  }));
  const started = performance.now();
  const m = growthModel({ history, rows, atlas: [], home: HOME, rowsFrom: "mint" }).model;
  const ms = performance.now() - started;
  const yours = m.buckets.find((bucket) => bucket.key === "yours")!;
  // The 100 largest take 150 MB each of the 20 GB, the 9,900 others 0.1 MB each and are not listed (under 50 MB);
  // Downloads keeps the rest.
  assert.equal(yours.grew, 100);
  assert.equal(Math.round(yours.change / MB), 15_000);
  const keep = grew(m).keep;
  assert.equal(keep.length, 1);
  assert.equal(keep[0][0], "Downloads");
  assert.ok(Math.abs((keep[0][1] as number) - (20_000 - 15_000 - 990)) <= 1, String(keep[0][1]));
  assert.ok(ms < 2_000, `${Math.round(ms)} ms`);
});
