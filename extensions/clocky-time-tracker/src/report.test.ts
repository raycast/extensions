import { describe, expect, it } from "vitest";
import { getReport, reportTable } from "./report";
import { OvertimeAccount, WorkCalendar } from "./types";

const h = 3_600_000;
const account: OvertimeAccount = {
  start: "2025-12-31",
  openingMs: 2 * h,
  adjustments: [
    { date: "2026-01-02", id: "1", kind: "Payout", note: "", amountMs: -h },
    { date: "2026-01-02", id: "2", kind: "Correction", note: "", amountMs: h / 2 },
  ],
};
const calendar: WorkCalendar = {
  schedule: { targetHours: 8, workDaysPerWeek: 5 },
  previous: [],
  plans: [{ from: "2026-01-01", region: "BE" }],
  leave: { "2026-01-05": "Vacation", "2026-01-06": "Sick Day", "2026-01-07": "Time Off in Lieu" },
};
const sessions = [
  { id: "1", start: "2025-12-31T15:00:00", end: "2026-01-01T02:00:00" },
  {
    id: "2",
    start: "2026-01-02T08:00:00",
    end: "2026-01-02T16:30:00",
    pauses: [{ start: "2026-01-02T12:00:00", end: "2026-01-02T12:30:00" }],
  },
];
const now = new Date("2026-01-08T11:00:00");

describe("Reports", () => {
  it("carries the previous year into January, splits overnight work, and separates payouts from net hours", () => {
    const report = getReport({ sessions, calendar, account, now }, now, false);
    expect(report.days).toHaveLength(8);
    expect(report.totals).toMatchObject({
      worked: 2,
      net: 10 * h,
      breaks: h / 2,
      credit: -6 * h,
      vacation: 1,
      sick: 1,
      holidays: 1,
      timeOff: 8 * h,
    });
    expect(report.overtime).toMatchObject({
      opening: 3 * h,
      closing: -3.5 * h,
      payouts: -h,
      corrections: h / 2,
      earned: -6 * h,
    });
    expect(reportTable(report.days).split("\n")).toHaveLength(9);
  });
  it("skips earlier untracked dates and stops at the end of the selected year", () => {
    const report = getReport({ sessions, calendar, account, now }, new Date("2025-02-01T12:00:00"), true);
    expect(report.months.map((m) => m.key)).toEqual(["2025-12"]);
    expect(report.totals.net).toBe(9 * h);
    expect(report.overtime?.closing).toBe(3 * h);
  });
  it("keeps earlier work visible without charging it to an account opened mid-month", () => {
    const report = getReport(
      { sessions, calendar, account: { start: "2026-01-05", openingMs: 10 * h, adjustments: [] }, now },
      now,
      false,
    );
    expect(report.totals.net).toBe(10 * h);
    expect(report.overtime).toMatchObject({ from: "2026-01-05", opening: 10 * h, earned: -8 * h, closing: 2 * h });
  });

  it("works independently of the overtime account and groups leap days correctly", () => {
    const end = new Date("2024-03-01T12:00:00");
    const report = getReport(
      { sessions: [{ id: "leap", start: "2024-02-01T08:00:00", end: "2024-02-01T10:00:00" }], calendar, now: end },
      end,
      true,
    );
    expect(report.days).toHaveLength(30);
    expect(report.months.map((m) => m.key)).toEqual(["2024-02", "2024-03"]);
    expect(report.overtime).toBeUndefined();
  });
});
