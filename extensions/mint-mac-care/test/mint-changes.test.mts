import assert from "node:assert/strict";
import { test } from "node:test";
import { PAGE_WAIT_MS, SETTLE_MS, WATCH_MS, watchStep, type Watch } from "../src/use-mint-changes.ts";

// An open command follows what Mint does on its own (2026-12-22): a Scan or a clean in the app while Free Disk or Mac
// Status is open was not shown until the command was opened again.

/** A run of looks, one every `WATCH_MS`: what was told, by the look's index. */
function follow(
  looks: Array<{ stamp?: string; page?: string; busy?: boolean }>,
  first: { seen?: string; page?: string } = { seen: "1" },
) {
  let watch: Watch = { seen: { scan: first.seen, page: first.page }, ownUntil: 0 };
  return looks.flatMap(({ stamp, page, busy = false }, index) => {
    const step = watchStep(watch, { scan: stamp, page, busy, now: 1_000_000 + index * WATCH_MS });
    watch = step.watch;
    return step.changed ? [{ index, ...step.changed }] : [];
  });
}
const pageWait = Math.ceil(PAGE_WAIT_MS / WATCH_MS);
const settle = Math.ceil(SETTLE_MS / WATCH_MS);
const times = <T,>(count: number, value: T) => Array.from({ length: count }, () => value);

test("a Scan in Mint is told once, with the Disk page drawn from it", () => {
  const first = { seen: "1", page: "a" };
  const drawn = [{ stamp: "1", page: "a" }, { stamp: "2", page: "a" }, ...times(5, { stamp: "2", page: "b" })];
  assert.deepEqual(follow(drawn, first), [{ index: 2, own: false, scan: true }]);
  // Both written between two looks: told at the next one.
  assert.deepEqual(follow(times(3, { stamp: "2", page: "b" }), first), [{ index: 0, own: false, scan: true }]);
  assert.deepEqual(follow([{ stamp: "1" }, { stamp: "1" }]), []);
});

test("a Scan whose page is not drawn (Mint's window closed) is told alone after a wait, and the page when it comes", () => {
  const first = { seen: "1", page: "a" };
  const late = [...times(pageWait + 3, { stamp: "2", page: "a" }), ...times(3, { stamp: "2", page: "b" })];
  assert.deepEqual(follow(late, first), [
    { index: pageWait, own: false, scan: true },
    { index: pageWait + 3, own: false, scan: false },
  ]);
});

test("the first Scan ever, with no file when the command opened, is told; a file that goes away is not", () => {
  assert.deepEqual(follow([{ stamp: undefined }, ...times(pageWait + 2, { stamp: "1" })], {}), [
    { index: 1 + pageWait, own: false, scan: true },
  ]);
  assert.deepEqual(follow([{ stamp: undefined }, { stamp: "1" }]), []);
});

test("what Raycast's own Scan or clean writes is told as its own, after it has settled", () => {
  const own = follow([{ stamp: "1", busy: true }, { stamp: "2", busy: true }, ...times(settle + 1, { stamp: "2" })]);
  assert.deepEqual(
    own.map((change) => change.own),
    [true],
  );
  assert.ok(own[0].index >= 1 + settle);
});

test("after a run that wrote nothing, Mint's next Scan is Mint's", () => {
  const later = follow([
    { stamp: "1", busy: true },
    ...times(settle + 2, { stamp: "1" }),
    ...times(pageWait + 1, { stamp: "2" }),
  ]);
  assert.deepEqual(later, [{ index: settle + 3 + pageWait, own: false, scan: true }]);
});
