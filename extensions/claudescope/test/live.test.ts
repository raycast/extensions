import assert from "node:assert/strict";
import { test } from "node:test";
import type { LiveResponse, LiveState } from "../src/lib/claudescope";
import { countLiveSessions, countsTitle, countsTooltip, lastCounts } from "../src/lib/live";
import { finishedSession, liveResponse, liveSession } from "./fixtures";

const NOW = Date.UTC(2027, 0, 1, 12);
const MINUTE = 60_000;

function response(states: LiveState[], extra: Partial<LiveResponse> = {}): LiveResponse {
  return liveResponse({ sessions: states.map((state, index) => liveSession(`s${index}`, state)), ...extra });
}

function counts(states: LiveState[], extra?: Partial<LiveResponse>) {
  const result = countLiveSessions(response(states, extra), NOW);
  assert.ok(result);
  return result;
}

test("idle sessions wait, busy ones work, and all others are not counted", () => {
  const states: LiveState[] = ["idle", "ended", "working", "tool", "unknown", "subagents", "idle"];
  assert.equal(countsTitle(counts(states, { finished: [finishedSession("f")] })), "2 / 3");
  assert.equal(countsTitle(counts(["tool"])), "0 / 1");
});

test("nothing is shown when no session waits or works", () => {
  const nothing = response(["ended", "unknown"], { finished: [finishedSession("f")], truncated: 4 });
  assert.equal(countLiveSessions(nothing, NOW), null);
});

test("sessions over the server's limit are in the tooltip only", () => {
  const limited = counts(["idle"], { truncated: 47 });
  assert.equal(countsTitle(limited), "1 / 0");
  assert.match(countsTooltip(limited), /47/);
});

test("earlier counts expire after 15 minutes", () => {
  const earlier = counts(["idle"]);
  assert.deepEqual(lastCounts(earlier, NOW + 15 * MINUTE - 1000), earlier);
  assert.equal(lastCounts(earlier, NOW + 15 * MINUTE + 1000), null);
  assert.equal(lastCounts(null, NOW), null);
});

test("the tooltip says that earlier counts are not updating and how old they are", () => {
  const earlier = counts(["idle"]);
  assert.match(countsTooltip(earlier, NOW + 7 * MINUTE), /not updating.*\b7m\b/i);
  assert.doesNotMatch(countsTooltip(earlier), /not updating/i);
});
