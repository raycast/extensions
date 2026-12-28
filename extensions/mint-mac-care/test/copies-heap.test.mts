// Round 11, VM walk 5 F2 (12-03, `/Volumes/MintVMs/runs/raycast-store-1203e/REPORT.md`): ↵ "Scan Optimizable" in Free
// Disk ended in "Command Out of Memory" (Raycast's 100 MB JS heap) twice, with 1,865 files at 4.5 GB.
//
// What must hold (CLAUDE.md, 2026-10-30: a cache or store does not grow with its data; at ten times the data, memory
// within a stated bound): the walk's look, from mint-cli's answer file to the screen and the cache write, run in a
// worker with Raycast's own limit (`copies-heap-probe.mts`), ends whole at 1,865 files and at ten times that; the
// view holds one of Mint's answers about copies, not the kept one beside it; and each answer Raycast's cache keeps is
// bounded by bytes, one per key, replaced by the next.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { register } from "node:module";
import test from "node:test";

register("./raycast-api-hook.mjs", import.meta.url);
const store = await import("../src/recent-store.ts");
const { Cache } = await import("./raycast-api-stub.mjs");
const cacheMap = () => (new Cache({ namespace: "mint-recent" }) as unknown as { values: Map<string, string> }).values;

type Probe = {
  items: number;
  ended?: string;
  answerBytes: number;
  copiesHeld: number;
  heapOpenMB: number;
  heapLookMB: number;
  heapLandedMB: number;
  heapKeptMB: number;
  peakMB: number;
  keptBytes: number;
  paneMB: number;
  commitMB: number;
};

/** The walk's look at `items` files, in its own process and a worker with Raycast's 100 MB heap. */
function probe(items: number, beats = 16): Probe {
  const out = execFileSync(
    process.execPath,
    [
      "--expose-gc",
      "--experimental-strip-types",
      "--import",
      new URL("./register.mjs", import.meta.url).pathname,
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      new URL("./copies-heap-probe.mts", import.meta.url).pathname,
      String(items),
      String(beats),
    ],
    { encoding: "utf8", timeout: 600_000 },
  );
  return JSON.parse(out.trim().split("\n").at(-1)!) as Probe;
}

/**
 * The bound, above what the probe's process holds before the opening (its modules): what the opening holds once the look
 * is kept, after a full collection. Two fifths of Raycast's 100 MB, the rest left to Raycast's runtime and React. Round
 * 11 measured 9.3 MB at 1,865 files and 32.1 MB at 18,650 here; `6c6e138ae6`, holding the kept look beside the new
 * one, 10.0 MB and 39.5 MB (`output/raycast-release-2026-12/proofs/fix11/f2-compare.txt`).
 */
const HELD_MB_MOST = 40;

test(
  "F2: the walk's look at 1,865 files and at ten times that ends whole in Raycast's 100 MB heap, one answer held",
  { timeout: 1_200_000 },
  () => {
    for (const items of [1_865, 18_650]) {
      const at = probe(items);
      const said = JSON.stringify(at);
      assert.equal(at.ended, undefined, `${items} files: the worker ended (${said})`);
      assert.equal(at.copiesHeld, 1, `${items} files: the kept look is let go once the new answer lands (${said})`);
      assert.ok(at.heapKeptMB < HELD_MB_MOST, `${items} files: ${at.heapKeptMB} MB held (${said})`);
      // Kept for the next opening, under the cache's bound per answer.
      assert.ok(at.keptBytes > 0 && at.keptBytes <= store.KEPT_BYTES_MOST, `${items} files: kept ${at.keptBytes} B`);
      console.log(`${items} files: ${said}`);
    }
  },
);

test("an answer Raycast keeps is bounded by bytes, one per key, replaced; past the bound the older one goes too", () => {
  cacheMap().clear();
  const key = "free-disk:2:copies";
  const small = (at: number) => ({
    at,
    data: { copies: { sessionID: "A", items: [{ id: "1", path: "/Users/y/a" }] } },
  });
  assert.equal(store.keepRecent(key, small(1)), true);
  assert.equal(store.keepRecent(key, small(2)), true);
  assert.equal(cacheMap().size, 1, "one record per key");
  assert.equal(store.readRecent<unknown>(key)?.at, 2, "the newer replaces the older");
  // One answer over the bound: not kept, and the older one does not stand in for it.
  const path = `/Users/y/${"x".repeat(200)}`;
  const items = Array.from({ length: Math.ceil(store.KEPT_BYTES_MOST / path.length) + 1 }, (_, id) => ({ id, path }));
  const huge = { at: 3, data: { copies: { sessionID: "B", items } } };
  assert.equal(store.keepRecent(key, huge), false);
  assert.equal(store.readRecent<unknown>(key), undefined);
  assert.equal(cacheMap().has(key), false);
  // Mint's last Scan the same way: past the bound, the older one (another `last-scan.json`) goes.
  store.keepSaved("S1", { sections: [] });
  assert.ok(store.readKeptSaved<unknown>("S1"));
  store.keepSaved("S2", { sections: items });
  assert.equal(store.readKeptSaved<unknown>("S1"), undefined);
  assert.equal(store.readKeptSaved<unknown>("S2"), undefined);
  // Every record the cache holds fits: no record past the bound was written.
  for (const value of cacheMap().values()) assert.ok(Buffer.byteLength(value) <= store.KEPT_BYTES_MOST);
});
