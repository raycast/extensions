import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import type { ContributionWeekInput } from "./contributions";

type ContributionsModule = typeof import("./contributions");

async function loadContributions(): Promise<ContributionsModule> {
  const moduleUrl = pathToFileURL(resolve("src/helpers/contributions.ts")).href;
  return (await import(moduleUrl)) as ContributionsModule;
}

function makeDay(date: string, contributionCount: number) {
  return { date, contributionCount, weekday: 0 };
}

test("summarizeContributions calculates totals, active days, and streaks without breaking on unfinished today", async () => {
  const { summarizeContributions } = await loadContributions();
  const weeks: ContributionWeekInput[] = [
    {
      contributionDays: [
        makeDay("2026-12-08", 2),
        makeDay("2026-12-09", 4),
        makeDay("2026-12-10", 1),
        makeDay("2026-12-11", 0),
        makeDay("2026-12-12", 3),
        makeDay("2026-12-13", 5),
        makeDay("2026-12-14", 2),
      ],
    },
    {
      contributionDays: [
        makeDay("2026-12-15", 0),
        // Future date beyond today should be ignored
        makeDay("2026-12-16", 9),
      ],
    },
  ];

  const summary = summarizeContributions(weeks, new Date("2026-12-15T12:00:00Z"));
  assert.deepEqual(summary, {
    total: 17,
    last30Days: 17,
    activeDays: 6,
    currentStreak: 3,
    longestStreak: 3,
  });
});

test("summarizeContributions distinguishes longest streak from broken current streak and respects 30-day window", async () => {
  const { summarizeContributions } = await loadContributions();
  const weeks: ContributionWeekInput[] = [
    {
      contributionDays: [
        makeDay("2026-10-01", 1),
        makeDay("2026-10-02", 2),
        makeDay("2026-10-03", 3),
        makeDay("2026-10-04", 4),
        makeDay("2026-12-14", 0),
        makeDay("2026-12-15", 0),
      ],
    },
  ];

  const summary = summarizeContributions(weeks, new Date("2026-12-15T12:00:00Z"));
  assert.deepEqual(summary, {
    total: 10,
    last30Days: 0,
    activeDays: 4,
    currentStreak: 0,
    longestStreak: 4,
  });
});

test("buildContributionChartData builds continuous daily points within 120-point limit and clamps chartMax for referenceLine", async () => {
  const { buildContributionChartData } = await loadContributions();
  const weeks: ContributionWeekInput[] = [
    {
      contributionDays: [makeDay("2026-12-10", 3), makeDay("2026-12-15", 2)],
    },
  ];

  const chart = buildContributionChartData(weeks, {
    timeRange: "30d",
    dailyGoal: 5,
    today: new Date("2026-12-15T12:00:00Z"),
  });

  assert.equal(chart.hasData, true);
  assert.equal(chart.points.length, 30);
  assert.equal(chart.rangeTotal, 5);
  assert.equal(chart.maxCount, 3);
  assert.equal(chart.referenceLine, 5);
  assert.equal(chart.chartMax, 5);
  assert.ok(chart.start < chart.end);
  assert.equal(chart.points[29]?.value, 2);
  assert.equal(chart.points[24]?.value, 3);
  assert.equal(chart.points[0]?.value, 0);

  const chart120 = buildContributionChartData(weeks, {
    timeRange: "120d",
    today: new Date("2026-12-15T12:00:00Z"),
  });
  assert.equal(chart120.points.length, 120);
});

test("buildContributionChartData aggregates weekly buckets for 1y view and scales daily goal by 7", async () => {
  const { buildContributionChartData } = await loadContributions();
  const weeks: ContributionWeekInput[] = [
    {
      contributionDays: [makeDay("2026-12-06", 1), makeDay("2026-12-07", 2), makeDay("2026-12-08", 3)],
    },
    {
      contributionDays: [makeDay("2026-12-13", 4), makeDay("2026-12-15", 5)],
    },
  ];

  const chart = buildContributionChartData(weeks, {
    timeRange: "1y",
    dailyGoal: 3,
    today: new Date("2026-12-15T12:00:00Z"),
  });

  assert.equal(chart.hasData, true);
  assert.equal(chart.points.length, 2);
  assert.deepEqual(
    chart.points.map((point) => point.value),
    [6, 9],
  );
  assert.equal(chart.rangeTotal, 15);
  assert.equal(chart.referenceLine, 21);
  assert.equal(chart.chartMax, 21);
});

test("buildContributionChartData marks empty calendar as hasData false", async () => {
  const { buildContributionChartData } = await loadContributions();
  const chart = buildContributionChartData([], {
    timeRange: "90d",
    today: new Date("2026-12-15T12:00:00Z"),
  });

  assert.equal(chart.hasData, false);
  assert.deepEqual(chart.points, []);
});

test("parseDailyGoal and resolveContributionTarget normalize preference inputs", async () => {
  const { parseDailyGoal, resolveContributionTarget } = await loadContributions();
  assert.equal(parseDailyGoal(undefined), undefined);
  assert.equal(parseDailyGoal(""), undefined);
  assert.equal(parseDailyGoal("0"), undefined);
  assert.equal(parseDailyGoal("-4"), undefined);
  assert.equal(parseDailyGoal("abc"), undefined);
  assert.equal(parseDailyGoal(" 5 "), 5);
  assert.equal(parseDailyGoal("3.6"), 4);

  assert.deepEqual(resolveContributionTarget(undefined), { mode: "viewer" });
  assert.deepEqual(resolveContributionTarget("   "), { mode: "viewer" });
  assert.deepEqual(resolveContributionTarget(" @octocat "), { mode: "user", login: "octocat" });
});
