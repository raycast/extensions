// Show Disk Growth, review 12-03 C-F15: one day of history is the decision's No history.

import assert from "node:assert/strict";
import test from "node:test";
import { readFolderHistory } from "../src/growth-history.ts";
import { loadGrowth } from "../src/growth-load.ts";
import { HOME, at, row, write } from "./growth-review-helpers.mts";

test("one day of history is the decision's No history, even with two Scans that day (review 12-03 C-F15)", async () => {
  const file = write([
    { at: at(0), key: true, u: row({ [`${HOME}/github/big`]: 9_000 }) },
    { at: at(0) + 60, key: false, u: row({ [`${HOME}/github/big`]: 19_000 }) },
  ]);
  const load = await loadGrowth({
    history: () => readFolderHistory(file),
    savedRows: async () => [],
    fileRows: async () => undefined,
    atlas: async () => [],
    home: HOME,
  });
  assert.deepEqual(load, { status: "noHistory" });
});
