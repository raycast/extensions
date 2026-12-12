import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activityContent,
  peekContent,
  replayContent,
  timeAgo,
} from "../src/lib/insights.ts";
import {
  accumulate,
  dayKey,
  periodTotals,
  readStatistics,
  recordRun,
  totalCount,
  windowDays,
} from "../src/lib/statistics.ts";

const names = new Map([
  ["com.example.a", "Alpha"],
  ["com.example.b", "Beta"],
]);
const app = (identifier, notifications) => ({ identifier, notifications });
const today = new Date(2026, 11, 12, 9, 47);
const report = {
  scope: "keep",
  database: { status: "ok", remaining: 4 },
  services: {
    status: "ran",
    mode: "interface",
    steps: [{ ok: true, durationMs: 13, detail: "must not persist" }],
  },
  timings: { preflightMs: 2, databaseMs: 3, archivesMs: 1 },
  durationMs: 19,
};

test("local history preserves old totals without inventing dates", () => {
  const legacy = {
    runs: 4,
    counts: [app("com.example.a", 8)],
    lastEngineMs: 7000,
    lastCommandMs: 7012,
  };
  const stats = readStatistics(JSON.stringify(legacy));
  assert.deepEqual(periodTotals(stats, "week", today), { counts: [], runs: 0 });
  assert.equal(periodTotals(stats, "all", today).runs, 4);
  assert.equal(
    activityContent(stats, "week", names, today).title,
    "No clears recorded",
  );
  const next = recordRun(
    stats,
    [app("com.example.a", 6), app("com.example.b", 2)],
    report,
    20,
    false,
    today,
  );
  assert.equal(totalCount(next.counts), 16);
  assert.equal(totalCount(periodTotals(next, "today", today).counts), 8);
  assert.equal(periodTotals(next, "week", today).runs, 1);
  assert.equal(next.trace.services[0].ms, 13);
  assert.ok(!JSON.stringify(next).includes("must not persist"));
  assert.deepEqual(readStatistics(JSON.stringify(next)), next);
  const second = recordRun(
    next,
    [],
    { ...report, services: { status: "skipped" } },
    2,
    false,
    today,
  );
  assert.deepEqual(second.last, next.last);
  assert.equal(second.trace.services.length, 0);
  assert.equal(second.days[0].runs, 2);
  assert.equal(second.runs, 6);
  assert.equal(second.last.kept, 4);
});

test("30-day cap, weekly boundary and calendar transitions are independent of elapsed hours", () => {
  let stats = readStatistics();
  for (let offset = 0; offset < 40; offset++) {
    const date = new Date(2026, 10, 3 + offset, 21, 30);
    stats = accumulate(
      stats,
      [app(offset % 2 ? "com.example.a" : "com.example.b", 1)],
      3,
      6,
      date,
    );
  }
  assert.equal(stats.days.length, 30);
  assert.equal(periodTotals(stats, "week", today).runs, 7);
  assert.equal(periodTotals(stats, "month", today).runs, 30);
  assert.equal(periodTotals(stats, "all", today).runs, 40);
  assert.equal(periodTotals(stats, "today", new Date(2026, 11, 13)).runs, 0);
  assert.equal(windowDays(stats, 7, today).at(-1).day, "2026-12-12");
  assert.equal(dayKey(new Date(2026, 2, 8, 23, 55), 1), "2026-03-09");
  assert.equal(dayKey(new Date(2026, 10, 1, 0, 5), -1), "2026-10-31");
  assert.equal(dayKey(new Date(2024, 2, 1), -1), "2024-02-29");
  assert.equal(dayKey(new Date(2026, 11, 31), 1), "2027-01-01");
});

test("date series accurately sums sparse days and excludes expired buckets", () => {
  let stats = readStatistics();
  for (const [offset, count] of [
    [-7, 100],
    [-4, 11],
    [-1, 2],
    [0, 3],
    [0, 5],
  ]) {
    stats = accumulate(
      stats,
      [app("com.example.a", count)],
      1,
      1,
      new Date(2026, 11, 12 + offset),
    );
  }
  const chart = activityContent(stats, "week", names, today);
  assert.deepEqual(chart.series.points, [0, 0, 11, 0, 0, 2, 8]);
  assert.equal(chart.title, "21 notifications cleared");
  assert.equal(chart.series.peak, "Peak 11");
  assert.equal(chart.rows[0].name, "Alpha");
  const month = activityContent(stats, "month", names, today);
  assert.equal(month.series.points.length, 30);
  assert.equal(month.title, "121 notifications cleared");
});

test("bad timing and history data cannot silently reset existing totals", () => {
  const stats = recordRun(
    readStatistics(),
    [app("com.example.a", 1)],
    report,
    20,
    true,
    today,
  );
  for (const bad of [
    { trace: {} },
    { trace: { ...stats.trace, refresh: "full" } },
    { trace: { ...stats.trace, services: [{ ms: 1, ok: 5 }] } },
    { last: {} },
    { last: { ...stats.last, apps: [] } },
    { last: { ...stats.last, at: -1 } },
    { days: {} },
    { days: [null] },
    { days: [...stats.days, ...stats.days] },
    { days: [{ ...stats.days[0], day: "2026-02-30" }] },
    { days: Array(31).fill(stats.days[0]) },
  ])
    assert.throws(
      () => readStatistics(JSON.stringify({ ...stats, ...bad })),
      /Invalid statistics/,
    );
  const partial = replayContent(stats.last, names);
  assert.match(partial.warning, /warning/);
  assert.match(partial.subtitle, /4 kept/);
  assert.equal(partial.kind, "replay");
});

test("Peek identifies protected apps, source ages and missing counts without guessing", () => {
  const a = app("COM.EXAMPLE.A", 2),
    b = app("com.example.b", 0);
  const rules = [
    { identifier: "com.example.a" },
    { identifier: "com.example.b" },
  ];
  const card = peekContent(
    [{ ...a, latest: +today - 61000 }, b],
    rules,
    names,
    +today,
  );
  assert.equal(card.title, "2+ notifications waiting");
  assert.equal(card.subtitle, "2 apps · 2+ protected");
  assert.equal(card.rows[0].name, "Alpha");
  assert.equal(card.rows[0].detail, "1m");
  assert.equal(card.rows[0].kept, true);
  assert.equal(card.rows[1].count, 0);
  assert.equal(peekContent([], rules, names).title, "Nothing waiting");
  assert.equal(
    peekContent([b], rules, names).subtitle,
    "1 app · Protected archives",
  );
  assert.equal(
    peekContent([app("com.example.a", 1)], [], names).title,
    "1 notification waiting",
  );
  const many = peekContent(
    Array.from({ length: 12 }, (_, i) => app("x.app" + i, 3)),
    [],
    names,
  );
  assert.equal(many.rows.length, 8);
  assert.equal(many.rows.at(-1).count, 15);
  assert.equal(many.rows.at(-1).name, "5 more apps");
  for (const [minutes, label] of [
    [-5, "now"],
    [0, "now"],
    [1, "1m"],
    [59, "59m"],
    [60, "1h"],
    [1439, "23h"],
    [1440, "1d"],
  ]) {
    assert.equal(timeAgo(+today - minutes * 60_000, +today), label);
  }
});
