import test from "node:test";
import assert from "node:assert/strict";
import { checkForNewCoupons } from "../src/coupon-notification-state.ts";

const course = (courseid, slug = `slug-${courseid}`) => ({ courseid, slug, title: `Course ${courseid}` });
const lookup = async () => "2025-01-01T00:00:00.000Z";

test("first check seeds active IDs silently without looking up details", async () => {
  let called = false;
  const result = await checkForNewCoupons(undefined, [course("1"), course("", "skip"), course("2", "")], 123, async () => {
    called = true;
    return null;
  });
  assert.deepEqual(result, { nextState: { enabledAt: 123, knownCourseIds: ["1"] }, newCourses: [] });
  assert.equal(called, false);
});

test("notifies on a new qualifying course once", async () => {
  const state = { enabledAt: Date.parse("2024-01-01"), knownCourseIds: [] };
  const result = await checkForNewCoupons(state, [course("1")], 10, lookup);
  assert.deepEqual(result.newCourses, [course("1")]);
  const repeated = await checkForNewCoupons(result.nextState, [course("1")], 11, lookup);
  assert.deepEqual(repeated.newCourses, []);
});

test("old relisted course is remembered without notification", async () => {
  const result = await checkForNewCoupons(
    { enabledAt: Date.parse("2024-01-01"), knownCourseIds: [] },
    [course("1")],
    10,
    async () => "2023-12-31T00:00:00Z",
  );
  assert.deepEqual(result.newCourses, []);
  assert.deepEqual(result.nextState.knownCourseIds, ["1"]);
});

test("deduplicates course rows and retries null detail results", async () => {
  const state = { enabledAt: 0, knownCourseIds: [] };
  let calls = 0;
  const rows = [course("1"), { ...course("1"), title: "duplicate" }];
  const first = await checkForNewCoupons(state, rows, 1, async () => {
    calls++;
    return null;
  });
  assert.equal(calls, 1);
  assert.deepEqual(first.nextState.knownCourseIds, []);
  const second = await checkForNewCoupons(first.nextState, rows, 2, async () => "2025-01-01T00:00:00Z");
  assert.equal(second.newCourses.length, 1);
});

test("detail lookup errors reject without returning advanced state", async () => {
  await assert.rejects(
    checkForNewCoupons({ enabledAt: 0, knownCourseIds: [] }, [course("1")], 1, async () => {
      throw new Error("network");
    }),
    /network/,
  );
});
