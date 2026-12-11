import assert from "node:assert/strict";
import test from "node:test";
import { activity, breakdown, compareActivity, dailyGoalProgress } from "../src/utils/insights.ts";
import { dailyChart, rankingChart, shareChart } from "../src/utils/charts.ts";

function day(date: string, seconds: number, projects: [string, number][] = []) {
  return {
    range: { date },
    grand_total: { total_seconds: seconds },
    projects: projects.map(([name, total_seconds]) => ({ name, total_seconds })),
  };
}

const summary = {
  cumulative_total: { seconds: 9000 },
  data: [
    day("2026-12-03", 5400, [
      ["A&B", 4500],
      ["Other", 900],
    ]),
    day("2026-12-01", 3600, [
      ["Other", 1350],
      ["A&B", 2250],
    ]),
    day("2026-12-02", 0),
  ],
};

test("calendar dates stay ordered and inactive days count toward the average", () => {
  assert.deepEqual(activity(summary), {
    totalSeconds: 9000,
    dailyAverageSeconds: 3000,
    activeDays: 2,
    days: [
      { date: "2026-12-01", seconds: 3600 },
      { date: "2026-12-02", seconds: 0 },
      { date: "2026-12-03", seconds: 5400 },
    ],
  });
});

test("shares are weighted by time across days, with missing dimensions allowed", () => {
  assert.deepEqual(breakdown(summary, "projects"), [
    { name: "A&B", seconds: 6750, percent: 75 },
    { name: "Other", seconds: 2250, percent: 25 },
  ]);
  assert.deepEqual(breakdown(summary, "editors"), []);
});

test("empty activity and breakdowns skip charts without dividing by zero", () => {
  const empty = activity({ cumulative_total: { seconds: 0 }, data: [] });
  assert.equal(empty.dailyAverageSeconds, 0);
  assert.equal(dailyChart(empty, "dark"), "");
  assert.equal(rankingChart([], "light"), "");
  assert.equal(shareChart([], "dark"), "");
});

test("charts escape labels and group the tail without losing ranked data", () => {
  const items = Array.from({ length: 8 }, (_, i) => ({
    name: i === 0 ? "<A&B>" : "Project " + i,
    percent: 12.5,
    seconds: 60,
  }));
  for (const theme of ["light", "dark"] as const) {
    const chart = shareChart(items, theme);
    assert.match(chart, /Others/);
    assert.match(chart, /37.5%/);
    for (const svg of [chart, rankingChart(items, theme)]) {
      assert.match(svg, /&lt;A&amp;B&gt;/);
      assert.doesNotMatch(svg, /NaN|Infinity|Project 7/);
    }
  }
  assert.equal(items.length, 8);
});

test("single-day blocks and monthly bars handle fractional time", () => {
  for (const length of [1, 7, 30]) {
    const days = Array.from({ length }, (_, i) => day(`2026-11-${String(i + 1).padStart(2, "0")}`, 12.5));
    const svg = dailyChart(activity({ data: days, cumulative_total: { seconds: length * 12.5 } }), "light");
    assert.match(svg, length === 1 ? /one hour/ : /Daily average/);
    assert.doesNotMatch(svg, /NaN|Infinity|Invalid Date/);
  }
});

test("equal coding totals can include both new and dropped languages", () => {
  const makeSummary = (name: string) => ({
    cumulative_total: { seconds: 3600 },
    data: [
      {
        languages: [
          { name, total_seconds: 3000 },
          { name: "SQL", total_seconds: 600 },
        ],
      },
    ],
  });
  assert.deepEqual(compareActivity(makeSummary("Go"), makeSummary("Rust")), {
    seconds: 0,
    percent: 0,
    languages: [
      { name: "Rust", seconds: -3000 },
      { name: "Go", seconds: 3000 },
    ],
  });
});

test("an empty day and a zero baseline give meaningful activity comparisons", () => {
  const empty = { cumulative_total: { seconds: 0 }, data: [] };
  const active = { cumulative_total: { seconds: 300 }, data: [{ languages: [] }] };
  assert.deepEqual(compareActivity(empty, active), { seconds: -300, percent: -100, languages: [] });
  assert.deepEqual(compareActivity(active, empty), { seconds: 300, percent: undefined, languages: [] });
  assert.deepEqual(compareActivity(empty, empty), { seconds: 0, percent: undefined, languages: [] });
});

test("Coding Today hides disabled goals and caps the ring without changing the total", () => {
  assert.equal(dailyGoalProgress(7200, 0), undefined);
  assert.equal(dailyGoalProgress(0, 4), 0);
  assert.equal(dailyGoalProgress(7200, 4), 0.5);
  assert.equal(dailyGoalProgress(18000, 4), 1);
});
