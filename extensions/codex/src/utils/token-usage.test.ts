import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateRecentTokenUsage,
  activityDays,
  chartReadings,
  shiftDay,
} from "./token-usage.ts";

test("uses calendar dates for today and the trailing seven days", () => {
  assert.deepEqual(
    calculateRecentTokenUsage(
      [
        { startDate: "2026-08-16", tokens: 99 },
        { startDate: "2026-08-17", tokens: 200 },
        { startDate: "2026-08-22", tokens: 300 },
        { startDate: "2026-08-23", tokens: 400 },
        { startDate: "2026-08-24", tokens: 88 },
      ],
      new Date(2026, 7, 23, 12),
    ),
    {
      todayTokens: 400,
      lastSevenDaysTokens: 900,
    },
  );
});

test("matches recent totals and chart readings across year boundaries and preserves missing days", () => {
  const now = new Date(2027, 0, 2, 0, 5);
  const buckets = [
    { startDate: "2027-01-03", tokens: 10 },
    { startDate: "2027-01-02", tokens: 11 },
    { startDate: "2026-02-29", tokens: 9 },
    { startDate: "2027-01-02", tokens: 7 },
    { startDate: "2026-12-30", tokens: -4 },
    { startDate: "2026-12-31", tokens: 0 },
    { startDate: "2026-12-29", tokens: 2 },
  ];
  assert.deepEqual(activityDays(buckets, now), [
    { date: "2026-12-29", tokens: 2 },
    { date: "2026-12-31", tokens: 0 },
    { date: "2027-01-02", tokens: 18 },
  ]);
  assert.deepEqual(calculateRecentTokenUsage(buckets, now), {
    todayTokens: 18,
    lastSevenDaysTokens: 20,
  });
  const points = chartReadings(buckets, now);
  assert.equal(points.length, 14);
  assert.deepEqual(points.slice(-5), [2, null, 0, null, 18]);
});

test("shifts local dates across leap days and daylight saving boundaries", () => {
  assert.equal(shiftDay("2024-02-28", 1), "2024-02-29");
  assert.equal(shiftDay("2026-03-08", 1), "2026-03-09");
});
