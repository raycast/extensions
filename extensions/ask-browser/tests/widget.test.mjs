import test from "node:test";
import assert from "node:assert/strict";
import { activeRuns } from "../src/active-runs.ts";

test("active runs prioritize attention and exclude finished work", () => {
  const runs = ["running", "completed", "needs_approval", "failed", "needs_input", "paused", "cancelled"]
    .map((status, i) => ({ runId: String(i), status }));
  const items = activeRuns({ runs });
  assert.deepEqual(items.map(item => item.label), ["Needs approval", "Needs input", "Paused", "Running"]);
  assert.equal(items[0].title, "Run 2");
  assert.throws(() => activeRuns({}));
});

test("prioritize before limiting the widget to twelve rows", () => {
  const runs = Array.from({ length: 14 }, (_, i) => ({ runId: String(i), status: "running" }));
  runs[13].status = "needs_input";
  const items = activeRuns({ runs });
  assert.equal(items.length, 12);
  assert.equal(items[0].id, "13");
});
