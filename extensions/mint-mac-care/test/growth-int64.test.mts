// Show Disk Growth, review 12-03 X-F3: Mint records KiB as Int64; a folder over 2 TiB keeps its size and its growth.

import assert from "node:assert/strict";
import test from "node:test";
import { HOME, KIB, at, historyOf, model } from "./growth-review-helpers.mts";

test("a folder over 2 TiB keeps its size and its growth (review 12-03 X-F3)", async () => {
  const TIB_KIB = 2 ** 30; // KiB in a TiB
  const sizes = (tib: number) => ({
    [HOME]: [tib * TIB_KIB, 1, 0, 0],
    [`${HOME}/VMs`]: [tib * TIB_KIB, 1, 0, 0],
    [`${HOME}/VMs/big`]: [tib * TIB_KIB, 1, 0, 0],
  });
  const history = await historyOf([
    { at: at(0), key: true, u: sizes(2.5) },
    { at: at(8), key: false, u: sizes(3) },
  ]);
  const big = history.paths.indexOf(`${HOME}/VMs/big`);
  assert.equal(history.kib.at(-1)![big], 3 * TIB_KIB, "the newest size, in KiB, as Mint wrote it");
  const keep = model(history).buckets.find((bucket) => bucket.key === "keep")!;
  assert.deepEqual(
    keep.parts.map((part) => [part.title, part.change]),
    [["big", 0.5 * TIB_KIB * KIB]],
  );
});
