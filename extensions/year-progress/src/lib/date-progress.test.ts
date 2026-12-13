import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDotBar,
  formatChineseYearSummary,
  formatDays,
  formatPercent,
  formatWeekStarts,
  formatYearSummary,
  getYearProgressMetrics,
  isLeapYear,
  msUntilNextLocalMidnight,
  watchLocalDate,
} from "./date-progress";
import { buildFullDotMatrixSvgDataUri, buildMiniDotMatrixIcon, buildQuarterDotIcon } from "./dot-matrix-svg";

describe("date-progress calculations", () => {
  it("detects leap years correctly", () => {
    assert.equal(isLeapYear(2024), true);
    assert.equal(isLeapYear(2026), false);
    assert.equal(isLeapYear(2000), true);
    assert.equal(isLeapYear(1900), false);
  });

  it("computes accurate metrics for 2026-12-11 (ISO week)", () => {
    const metrics = getYearProgressMetrics(new Date(2026, 11, 11, 9, 30, 0), "iso");

    assert.equal(metrics.year, 2026);
    assert.equal(metrics.month, 12);
    assert.equal(metrics.monthName, "December");
    assert.equal(metrics.dayOfMonth, 11);
    assert.equal(metrics.isLeapYear, false);
    assert.equal(metrics.totalDays, 365);
    assert.equal(metrics.dayOfYear, 345);
    assert.equal(metrics.daysRemaining, 20);
    assert.equal(metrics.weekNumber, 50);
    assert.equal(metrics.totalWeeks, 53);
    assert.equal(metrics.weeksRemaining, 3);
    assert.equal(metrics.quarter, 4);
    assert.equal(metrics.quarterDay, 72);
    assert.equal(metrics.quarterTotalDays, 92);
    assert.equal(metrics.quarterDaysRemaining, 20);
    assert.equal(metrics.monthTotalDays, 31);
    assert.equal(metrics.monthDaysRemaining, 20);
  });

  it("counts future week starts in the calendar year independently of the ISO week-year", () => {
    for (const [date, weekYear, week, total, left] of [
      ["2024-12-29", 2024, 52, 52, 1],
      ["2024-12-30", 2025, 1, 52, 0],
      ["2024-12-31", 2025, 1, 52, 0],
      ["2025-01-01", 2025, 1, 52, 52],
      ["2026-12-31", 2026, 53, 53, 0],
      ["2027-01-01", 2026, 53, 53, 52],
      ["2027-01-04", 2027, 1, 52, 51],
    ] as const) {
      const m = getYearProgressMetrics(new Date(`${date}T12:00:00`), "iso");
      assert.deepEqual([m.weekYear, m.weekNumber, m.totalWeeks, m.weeksRemaining], [weekYear, week, total, left], date);
    }
  });

  it("counts Sundays in US mode and disambiguates ISO week-years in both summaries", () => {
    const saturday = getYearProgressMetrics(new Date(2024, 11, 28), "us");
    const sunday = getYearProgressMetrics(new Date(2024, 11, 29), "us");
    assert.equal(saturday.weeksRemaining, 1);
    assert.equal(sunday.weeksRemaining, 0);
    assert.equal(sunday.weekYear, 2024);
    const lastDay = getYearProgressMetrics(new Date(2024, 11, 31), "iso");
    assert.match(formatYearSummary(lastDay), /2024 Year Progress · 100%.*Week 1 of 52 \(ISO 2025\)/);
    assert.match(formatChineseYearSummary(lastDay), /2024 年进度 100%.*2025 年第 1 周/);
  });

  it("handles leap year boundaries (2024-02-29 and 2024-12-31)", () => {
    const leapDay = getYearProgressMetrics(new Date(2024, 1, 29, 12, 0, 0), "iso");
    assert.equal(leapDay.totalDays, 366);
    assert.equal(leapDay.dayOfYear, 60);
    assert.equal(leapDay.daysRemaining, 306);
    assert.equal(leapDay.quarter, 1);
    assert.equal(leapDay.quarterTotalDays, 91);

    const lastDay = getYearProgressMetrics(new Date(2024, 11, 31, 23, 59, 0), "us");
    assert.equal(lastDay.dayOfYear, 366);
    assert.equal(lastDay.daysRemaining, 0);
    assert.equal(lastDay.yearFraction, 1);
    assert.equal(formatPercent(lastDay.yearFraction, 0), "100%");
    assert.equal(formatPercent(lastDay.yearFraction, 1), "100.0%");
    assert.equal(buildDotBar(lastDay.yearFraction, 10), "●●●●●●●●●●");
  });

  it("never shows 100% or full dots while days remain", () => {
    const dec30 = getYearProgressMetrics(new Date(2026, 11, 30, 12, 0, 0), "iso");
    assert.equal(dec30.daysRemaining, 1);
    assert.equal(formatPercent(dec30.yearFraction, 0), "99%");
    assert.equal(formatPercent(dec30.yearFraction, 1), "99.7%");
    assert.equal(buildDotBar(dec30.yearFraction, 10), "●●●●●●●●●○");
  });

  it("uses a compact single row of 10 dots by default or 12 when selected", () => {
    assert.equal(buildDotBar(347 / 365), "●●●●●●●●●○");
    assert.equal(buildDotBar(347 / 365, 12), "●●●●●●●●●●●○");
    assert.equal(buildDotBar(1, 12), "●●●●●●●●●●●●");
  });

  it("uses singular days and describes future week starts at year boundaries", () => {
    assert.equal(formatDays(0), "0 days");
    assert.equal(formatDays(1), "1 day");
    assert.equal(formatDays(2), "2 days");
    const dec30 = getYearProgressMetrics(new Date(2024, 11, 30));
    assert.match(formatYearSummary(dec30), /1 day left/);
    assert.equal(formatWeekStarts(dec30), "Last week of 2024");
    assert.equal(
      formatWeekStarts(getYearProgressMetrics(new Date(2024, 11, 29))),
      "1 more week starts before the end of 2024",
    );
    assert.equal(
      formatWeekStarts(getYearProgressMetrics(new Date(2026, 11, 14))),
      "2 more weeks start before the end of 2026",
    );
  });

  it("formats dot bars and summary strings cleanly", () => {
    assert.equal(buildDotBar(0.09, 10), "●○○○○○○○○○");
    assert.equal(buildDotBar(0.5, 12), "●●●●●●○○○○○○");

    const metrics = getYearProgressMetrics(new Date(2026, 11, 11, 9, 0, 0), "iso");
    assert.equal(
      formatYearSummary(metrics, 0),
      "2026 Year Progress · 95% · Day 345 of 365 · 20 days left · Week 50 of 53 · Q4",
    );
    assert.equal(
      formatChineseYearSummary(metrics, 1),
      "2026 年进度 94.5%｜345 / 365 天｜剩余 20 天｜第 50 周｜第四季度",
    );
  });

  it("computes positive milliseconds until next local midnight", () => {
    const ms = msUntilNextLocalMidnight(new Date(2026, 11, 11, 23, 59, 50, 0));
    assert.equal(ms, 11_000);
  });

  it("updates at successive local midnights and cancels the next update on unmount", (t) => {
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: new Date(2024, 11, 30, 23, 59, 59) });
    const updates: Date[] = [];
    const stop = watchLocalDate((date) => updates.push(date));
    t.mock.timers.tick(1_999);
    assert.equal(updates.length, 0);
    t.mock.timers.tick(1);
    assert.deepEqual(updates, [new Date(2024, 11, 31, 0, 0, 1)]);
    t.mock.timers.tick(msUntilNextLocalMidnight());
    assert.equal(updates.length, 2);
    assert.deepEqual(updates[1], new Date(2025, 0, 1, 0, 0, 1));
    stop();
    t.mock.timers.tick(msUntilNextLocalMidnight());
    assert.equal(updates.length, 2);
  });

  it("uses the actual local date after a delayed timer and schedules from that date", (t) => {
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: new Date(2026, 2, 31, 23, 59, 59) });
    const updates: Date[] = [];
    const stop = watchLocalDate((date) => updates.push(date));
    const wake = new Date(2026, 3, 2, 10);
    t.mock.timers.setTime(wake.getTime());
    t.mock.timers.tick(0);
    assert.deepEqual(updates, [wake]);
    t.mock.timers.tick(msUntilNextLocalMidnight());
    assert.deepEqual(updates, [wake, new Date(2026, 3, 3, 0, 0, 1)]);
    stop();
  });
});

describe("dot-matrix SVG generators", () => {
  for (const mode of ["365", "144"] as const) {
    it(`fits the entire ${mode} matrix above Raycast's action bar in common and leap years`, () => {
      // The screenshot shows a 908px-wide image with 630px before the bottom fade.
      for (const year of [2026, 2024]) {
        const metrics = getYearProgressMetrics(new Date(year, 11, 31));
        const uri = buildFullDotMatrixSvgDataUri(metrics, { mode, appearance: "light", decimalPlaces: 1 });
        const svg = Buffer.from(uri.split(",")[1], "base64").toString("utf8");
        const bounds = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
        assert.ok(bounds);
        const [, width, height] = bounds.map(Number);
        assert.ok((908 * height) / width <= 630, `Card is too tall: ${width}×${height}`);

        const dots = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)];
        assert.equal(dots.length, mode === "365" ? metrics.totalDays : 144);
        for (const dot of dots) {
          const [, x, y, radius] = dot.map(Number);
          assert.ok(x - radius >= 0 && x + radius <= width && y - radius >= 0 && y + radius <= height);
        }
      }
    });
  }

  it("generates valid base64 SVG data URIs for mini icons and full detail cards", () => {
    const mini = buildMiniDotMatrixIcon(0.5);
    assert.ok(mini.light.startsWith("data:image/svg+xml;base64,"));
    assert.ok(mini.dark.startsWith("data:image/svg+xml;base64,"));

    const quarterIcon = buildQuarterDotIcon(4);
    assert.ok(quarterIcon.light.startsWith("data:image/svg+xml;base64,"));
    assert.ok(quarterIcon.dark.startsWith("data:image/svg+xml;base64,"));

    const metrics = getYearProgressMetrics(new Date(2026, 11, 11, 9, 0, 0), "iso");
    const uri365 = buildFullDotMatrixSvgDataUri(metrics, {
      mode: "365",
      appearance: "dark",
      decimalPlaces: 0,
    });
    const decoded = Buffer.from(uri365.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
    assert.ok(decoded.includes(">2026</text>"));
    assert.equal((decoded.match(/<circle /g) ?? []).length, 365);

    const uri144 = buildFullDotMatrixSvgDataUri(metrics, {
      mode: "144",
      appearance: "light",
      decimalPlaces: 1,
    });
    const decoded144 = Buffer.from(uri144.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
    assert.equal((decoded144.match(/<circle /g) ?? []).length, 144);
  });
});
