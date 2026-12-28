import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { isLookAction } from "../src/mint-cli.ts";
import { strikePlan } from "../src/progress-estimate.ts";
import { ACTIONABLE_MS, REUSE_MS, canActOn, looksAgain, scannedAgo } from "../src/recent-answer.ts";

const NOW = Date.parse("2026-11-10T22:00:00-08:00");
const minutes = (count: number) => ({ at: NOW - count * 60_000 });

test("an opening shows the kept answer for an hour and looks again after it", () => {
  assert.equal(looksAgain(undefined, NOW), true);
  assert.equal(looksAgain(minutes(0), NOW), false);
  assert.equal(looksAgain(minutes(59), NOW), false);
  assert.equal(looksAgain({ at: NOW - REUSE_MS }, NOW), true);
  assert.equal(looksAgain(minutes(180), NOW), true);
  // A clock that moved back never makes an answer from the future current.
  assert.equal(looksAgain({ at: NOW + 60_000 }, NOW), true);
});

test("↵ acts on a kept answer only while Mint still holds its review", () => {
  assert.equal(canActOn(undefined, NOW), false);
  assert.equal(canActOn(minutes(13), NOW), true);
  assert.equal(canActOn({ at: NOW - ACTIONABLE_MS }, NOW), false);
  assert.equal(canActOn(minutes(30), NOW), false);
  assert.equal(canActOn({ at: NOW + 60_000 }, NOW), false);
  // Mint keeps a review 15 minutes (MCPPlanStore.lifetime): the window ends before it.
  assert.ok(ACTIONABLE_MS < 15 * 60_000);
});

test("the placeholder says when the rows on screen were found", () => {
  assert.equal(scannedAgo(NOW - 20_000, NOW), "just now");
  assert.equal(scannedAgo(NOW - 12 * 60_000, NOW), "12 min ago");
  assert.equal(scannedAgo(NOW - 2 * 3_600_000, NOW), "2 h ago");
  assert.equal(scannedAgo(NOW - 30 * 3_600_000, NOW), "1 day ago");
  assert.equal(scannedAgo(NOW - 75 * 3_600_000, NOW), "3 days ago");
});

test("a run's rows are struck in about two seconds at any length", () => {
  for (const total of [1, 5, 10, 40, 41, 200, 1_791, 20_000]) {
    const { pace, batch } = strikePlan(total);
    const ticks = Math.ceil(total / batch);
    assert.ok(pace >= 50 && pace <= 180, `${total}: pace ${pace}`);
    assert.ok(ticks * pace <= 2_100, `${total}: ${ticks} ticks of ${pace} ms`);
  }
  // 1,791 files took 90 s one row a tick on 2026-11-10; now 45 rows a tick.
  assert.deepEqual(strikePlan(1_791), { pace: 50, batch: 45 });
  assert.deepEqual(strikePlan(10), { pace: 180, batch: 1 });
  assert.deepEqual(strikePlan(0), { pace: 180, batch: 1 });
});

// Every action the extension sends is a look or one of these, which change
// something and are never ended when a command closes.
const CHANGES = new Set([
  "agent.optimize",
  "autocare.disk",
  "autocare.folder",
  "autocare.memory",
  "disk.clean",
  "disk.compress",
  "disk.optimize",
  "disk.trash.remove",
  "handling.set",
  "memory.release",
  "organize.add",
  "organize.configure",
  "organize.remove",
  "organize.run",
  "pictures.keep",
  "pictures.remove",
  "plan.checkout",
  "rules.enable",
  "undo.execute",
  "uninstall.execute",
]);

// Requests that only read but are not on Mint's list of stoppable ones: never ended either.
const NOT_STOPPABLE = new Set(["plan.value"]);

test("closing a command ends only requests that look", () => {
  const sources = readdirSync(new URL("../src/", import.meta.url), { recursive: true })
    .map(String)
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8"))
    .join("\n");
  const sent = new Set([...sources.matchAll(/action: "([a-z.-]+)"/g)].map((match) => match[1]));
  assert.ok(sent.size > 30, `found ${sent.size} actions`);
  for (const action of sent) {
    if (CHANGES.has(action)) assert.equal(isLookAction(action), false, `${action} changes something`);
    else if (NOT_STOPPABLE.has(action)) assert.equal(isLookAction(action), false, `${action} is not stoppable in Mint`);
    else assert.equal(isLookAction(action), true, `${action} is neither a look nor a known change`);
  }
});

test("every look the extension ends is one Mint itself lets a caller stop", (t) => {
  // In the Mint repository only: the Store's copy of the extension has no Mint sources beside it.
  const swift = new URL("../../../Mint/Integrations/RaycastSurfaceCommand.swift", import.meta.url);
  let source: string;
  try {
    source = readFileSync(swift, "utf8");
  } catch {
    t.skip("Mint's sources are not beside this copy");
    return;
  }
  const block = source.match(/stoppableActions: Set<String> = \[([\s\S]*?)\]/)?.[1] ?? "";
  const stoppable = new Set([...block.matchAll(/"([a-z.-]+)"/g)].map((match) => match[1]));
  assert.ok(stoppable.size > 20, `read ${stoppable.size} stoppable actions`);
  const sources = readdirSync(new URL("../src/", import.meta.url), { recursive: true })
    .map(String)
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8"))
    .join("\n");
  for (const [, action] of sources.matchAll(/action: "([a-z.-]+)"/g)) {
    if (isLookAction(action)) assert.ok(stoppable.has(action), `${action} is ended here but not stoppable in Mint`);
  }
});
