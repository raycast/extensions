import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWorkoutAgenda, workoutDayLabel } from "../src/widget-agenda.ts";

const page = (activities, total = activities.length) => ({
  activities,
  total,
  limit: 1,
  offset: 0,
});

test("keeps today's sessions and reads the nearest plan from the last page", async () => {
  const calls = [];
  const completed = { id: "today", date: "2026-12-08", completed: true };
  const next = { id: "next", date: "2026-12-09", completed: false };
  const result = await loadWorkoutAgenda("2026-12-08", async (params) => {
    calls.push(params);
    if (params.to) return page([completed]);
    if (params.offset === 249) return page([next], 250);
    return page([{ id: "distant", date: "2027-12-01" }], 250);
  });
  assert.deepEqual(result.activities, [completed]);
  assert.equal(result.next, next);
  assert.deepEqual(calls[2], {
    from: "2026-12-09",
    completed: "false",
    limit: 1,
    offset: 249,
  });
});

test("can show the next session on a rest day without an extra page request", async () => {
  let requests = 0;
  const next = { id: "next", date: "2027-01-01", completed: false };
  const result = await loadWorkoutAgenda("2026-12-31", async (params) => {
    requests++;
    if (params.to) return page([]);
    assert.equal(params.from, "2027-01-01");
    return page([next]);
  });
  assert.equal(requests, 2);
  assert.deepEqual(result.activities, []);
  assert.equal(result.next, next);
});

test("does not invent a next workout when no future plans exist", async () => {
  const result = await loadWorkoutAgenda("2026-12-08", async () => page([]));
  assert.equal(result.next, undefined);
});

test("labels calendar days across month and year boundaries", () => {
  assert.equal(workoutDayLabel("2026-12-08T00:00:00Z", "2026-12-08"), "Today");
  assert.equal(workoutDayLabel("2027-01-01", "2026-12-31"), "Tomorrow");
  assert.equal(workoutDayLabel("2026-12-10", "2026-12-08"), "Dec 10");
  assert.equal(workoutDayLabel("2027-01-02", "2026-12-31"), "Jan 2, 2027");
});
