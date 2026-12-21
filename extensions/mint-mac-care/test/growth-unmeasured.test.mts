// Show Disk Growth, review 12-03 C-F6: a folder Mint could not read is unknown, never absent.

import assert from "node:assert/strict";
import test from "node:test";
import { HOME, L, at, grew, historyOf, model, row } from "./growth-review-helpers.mts";

// The p1 proof's folders: the parents hold their folders and a few loose files that never change.
const mail = (v10: number) =>
  row({
    [HOME]: 6000 + v10,
    [L]: 3000 + v10,
    [`${L}/Mail`]: v10,
    [`${L}/Mail/V10`]: v10,
    [`${HOME}/work`]: 200,
  });
const unreadable = [HOME, L, `${L}/Mail`, `${L}/Mail/V10`];

test("a folder Mint could not read on the window's first day has not grown by its whole size (review 12-03 C-F6)", async () => {
  const history = await historyOf([
    { at: at(0), key: true, u: mail(3000) },
    // The same day, a later Scan could not read ~/Library/Mail/V10: Mint lists it and every folder above it.
    { at: at(0, 18), key: false, u: {}, unmeasured: unreadable },
    // Eight days later each is read again, at exactly the size it had on day 0.
    { at: at(8), key: false, u: mail(3000) },
  ]);
  assert.deepEqual(grew(model(history)), { optimizable: [], safeToClean: [], yours: [], keep: [] });
});

test("a start Mint could not read takes the nearest earlier day it was read (review 12-03 C-F6)", async () => {
  const history = await historyOf([
    { at: at(0), key: true, u: mail(3000) },
    // Day 1, the window's first day, could not be read; day 8 reads V10 at 4 GB.
    { at: at(1), key: false, u: {}, unmeasured: unreadable },
    { at: at(8), key: false, u: mail(4000) },
  ]);
  const m = model(history);
  assert.deepEqual(grew(m).keep, [["V10", 1000, false]]);
});

test("a folder Mint could not read in the last Scan is not gone (review 12-03 C-F6)", async () => {
  const history = await historyOf([
    { at: at(0), key: true, u: mail(3000) },
    { at: at(5), key: false, u: mail(4000) },
    // The newest Scan could not read it: unknown now, never "Gone since the last Scan".
    { at: at(8), key: false, u: {}, unmeasured: unreadable },
  ]);
  assert.deepEqual(grew(model(history)).keep, [["V10", 1000, false]]);
});

test("a key line leaves out what Mint could not read: still unknown there, never gone (review 12-03 C-F6)", async () => {
  // Mint writes no `unmeasured` on a key line and leaves its unreadable folders out of it (FolderShapeHistory.swift
  // `append`), so a folder unread before the key line and missing from it is unknown, not gone.
  const keyWithout = (v10: number) => {
    const u = mail(v10);
    for (const path of unreadable) delete u[path];
    return u;
  };
  const history = await historyOf([
    { at: at(0), key: true, u: mail(3000) },
    { at: at(1), key: false, u: {}, unmeasured: unreadable },
    // The window starts on day 2, the key line's day.
    { at: at(2), key: true, u: keyWithout(3000) },
    { at: at(9), key: false, u: mail(3000) },
  ]);
  assert.deepEqual(grew(model(history)), { optimizable: [], safeToClean: [], yours: [], keep: [] });
});
