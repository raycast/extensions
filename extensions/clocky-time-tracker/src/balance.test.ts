import { describe, expect, it } from "vitest";
import { dailyReport, durationInput, getBalance, parseDuration, updateSchedule } from "./balance";
import { OvertimeAccount, Session, WorkCalendar } from "./types";
import { getDayTarget, getEstimatedWorkEnd, getWeekSummary } from "./utils";

const hour = 3_600_000;
const monday = "2026-09-07";
const tuesday = "2026-09-08";
const calendar: WorkCalendar = { schedule: { workDaysPerWeek: 5, targetHours: 8 }, previous: [], leave: {} };
const account: OvertimeAccount = { start: monday, openingMs: 2 * hour, adjustments: [] };
const session = (date: string, start: string, end: string): Session => ({
  id: date + start,
  start: `${date}T${start}:00`,
  end: `${date}T${end}:00`,
});

describe("Overtime balance", () => {
  it("counts net work across Sessions and only deducts the target once", () => {
    const morning = session(monday, "08:00", "13:00");
    morning.pauses = [{ start: monday + "T10:00:00", end: monday + "T10:30:00" }];
    const afternoon = session(monday, "13:30", "18:00");
    const now = new Date(tuesday + "T09:00:00");
    const result = getBalance([morning, afternoon], calendar, account, now);
    expect(result.balance).toBe(3 * hour);
    expect(result.days.map((day) => day.change)).toEqual([hour, 0]);
    expect(getBalance([morning], calendar, account, now).balance).toBe(-1.5 * hour);
  });

  it("ignores work before the start, even for an overnight Session with a Pause spanning midnight", () => {
    const overnight = {
      id: "overnight",
      start: "2026-09-06T22:00:00",
      end: monday + "T06:00:00",
      pauses: [{ start: "2026-09-06T23:45:00", end: monday + "T00:15:00" }],
    };
    const now = new Date(tuesday + "T00:00:00");
    const result = getBalance([overnight], calendar, account, now);
    expect(result.days[0].net).toBe(5.75 * hour);
    expect(result.balance).toBe(-0.25 * hour);
  });

  it("does not charge an unfinished day until midnight and shows the projected closing balance", () => {
    const sessions = [session(monday, "09:00", "15:00")];
    const today = getBalance(sessions, calendar, account, new Date(monday + "T16:00:00"));
    expect(today.balance).toBe(2 * hour);
    expect(today.ifDoneToday).toBe(0);
    const tomorrow = getBalance(sessions, calendar, account, new Date(tuesday + "T00:00:00"));
    expect(tomorrow.balance).toBe(0);
  });

  it("credits live overtime and stops when the open Session is paused", () => {
    const open = { id: "active", start: monday + "T08:00:00", pauses: [{ start: monday + "T17:15:00" }] };
    const result = getBalance([open], calendar, account, new Date(monday + "T19:00:00"));
    expect(result.balance).toBe(3.25 * hour);
    expect(result.ifDoneToday).toBe(result.balance);
  });

  it("carries a shortfall through a week boundary and credits weekend work", () => {
    const result = getBalance(
      [session("2026-09-12", "10:00", "12:30")],
      calendar,
      { ...account, start: "2026-09-11" },
      new Date("2026-09-14T08:30:00"),
    );
    expect(result.days.map((day) => day.change)).toEqual([-8 * hour, 2.5 * hour, 0, 0]);
    expect(result.balance).toBe(-3.5 * hour);
  });

  it("waives targets on paid leave, while still crediting work", () => {
    const result = getBalance(
      [session(tuesday, "10:00", "11:00")],
      {
        ...calendar,
        leave: { [monday]: "Vacation", [tuesday]: "Public Holiday", "2026-09-09": "Sick Day" },
      },
      account,
      new Date("2026-09-10T09:00:00"),
    );
    expect(result.balance).toBe(3 * hour);
  });

  it("deducts only missing hours for time off in lieu, once, even on the current day", () => {
    const result = getBalance(
      [session(tuesday, "08:00", "14:00")],
      {
        ...calendar,
        leave: { [monday]: "Time Off in Lieu", [tuesday]: "Time Off in Lieu" },
      },
      account,
      new Date(tuesday + "T15:00:00"),
    );
    expect(result.days.map((day) => day.change)).toEqual([-8 * hour, -2 * hour]);
    expect(result.balance).toBe(-8 * hour);
    expect(result.ifDoneToday).toBe(-8 * hour);
  });

  it("applies payouts and corrections by date without changing worked hours", () => {
    const result = getBalance(
      [session(monday, "08:00", "16:00")],
      calendar,
      {
        ...account,
        adjustments: [
          { id: "1", date: monday, kind: "Payout", amountMs: -hour, note: "" },
          { id: "2", date: tuesday, kind: "Correction", amountMs: hour / 2, note: "" },
          { id: "3", date: tuesday, kind: "Correction", amountMs: -hour / 4, note: "" },
        ],
      },
      new Date(tuesday + "T09:00:00"),
    );
    expect(result.days.map((day) => day.balance)).toEqual([hour, 1.25 * hour]);
    expect(result.days[0].net).toBe(8 * hour);
  });

  it("flags only past scheduled days without Sessions or a recorded absence", () => {
    const result = getBalance(
      [session(monday, "08:00", "12:00")],
      {
        ...calendar,
        leave: { [tuesday]: "Vacation", "2026-09-10": "Time Off in Lieu", "2026-09-11": "Sick Day" },
      },
      account,
      new Date("2026-09-14T09:00:00"),
    );
    expect(result.days.filter((day) => day.missing).map((day) => day.key)).toEqual(["2026-09-09"]);
  });

  it("exports credited time, adjustments and balance as separate columns in seconds", () => {
    const result = getBalance(
      [session(monday, "08:00", "17:00")],
      calendar,
      {
        ...account,
        adjustments: [{ id: "1", date: monday, kind: "Payout", amountMs: -hour / 2, note: "" }],
      },
      new Date(monday + "T18:00:00"),
    );
    expect(dailyReport(result.days).split("\n")[1].split("\t")).toEqual([
      monday,
      "Work day",
      "32400",
      "28800",
      "3600",
      "-1800",
      "9000",
    ]);
  });

  it("preserves elapsed time across both daylight saving transitions", () => {
    for (const [start, end] of [
      ["2026-03-28", "2026-03-30"],
      ["2026-10-24", "2026-10-26"],
    ]) {
      const overnight = { id: "night", start: start + "T23:00:00", end: end + "T00:00:00" };
      const { balance } = getBalance(
        [overnight],
        calendar,
        { start, openingMs: 0, adjustments: [] },
        new Date(overnight.end),
      );
      expect(balance).toBe(Date.parse(overnight.end) - Date.parse(overnight.start));
    }
  });
});

describe("Weekly progress", () => {
  it("stops moving the estimated end after the target is reached", () => {
    const now = new Date(monday + "T17:00:00");
    expect(getEstimatedWorkEnd(now, 7 * hour, 8 * hour)).toEqual(new Date(monday + "T18:00:00"));
    expect(getEstimatedWorkEnd(now, 8 * hour, 8 * hour)).toBeNull();
    expect(getEstimatedWorkEnd(now, 9 * hour, 8 * hour)).toBeNull();
  });

  it("shows a positive Monday without deducting Tuesday to Friday", () => {
    const now = new Date(monday + "T18:00:00");
    const week = getWeekSummary([session(monday, "08:00", "17:00")], now, calendar, now);
    expect(week.targetMs).toBe(40 * hour);
    expect(week.delta).toBe(hour);
    expect(week.days.map((day) => day.credit)).toEqual([hour, 0, 0, 0, 0]);
  });

  it("keeps historical targets after multiple changes, including two on one day", () => {
    const first = updateSchedule(calendar, { workDaysPerWeek: 5, targetHours: 7 }, tuesday);
    const second = updateSchedule(first, { workDaysPerWeek: 4, targetHours: 6 }, tuesday);
    const changed = { ...updateSchedule(second, calendar.schedule, "2026-09-09"), leave: {} };
    expect(getDayTarget(new Date(monday + "T12:00:00"), changed).targetMs).toBe(8 * hour);
    expect(getDayTarget(new Date(tuesday + "T12:00:00"), changed).targetMs).toBe(6 * hour);
    expect(getDayTarget(new Date("2026-09-09T12:00:00"), changed).targetMs).toBe(8 * hour);
  });
});

describe("Duration input", () => {
  it("accepts signed hours and minutes, including negative balances under an hour", () => {
    expect(parseDuration("-0:45")).toBe(-0.75 * hour);
    expect(parseDuration("+120:30")).toBe(120.5 * hour);
    expect(parseDuration(" 2 ")).toBe(2 * hour);
    expect(durationInput(-0.75 * hour)).toBe("-0:45");
  });

  it("rejects ambiguous or invalid durations", () => {
    for (const invalid of ["", "2:60", "1.5", "2:3", "--1", "3h"]) expect(parseDuration(invalid)).toBeUndefined();
  });
});
