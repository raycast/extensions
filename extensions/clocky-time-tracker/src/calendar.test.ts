import { describe, expect, it } from "vitest";
import { getBalance } from "./balance";
import { holidayName, regions } from "./calendar";
import { WorkCalendar } from "./types";
import { getDayTarget, getWeekSummary } from "./utils";

const hour = 3600000;
const calendar: WorkCalendar = {
  schedule: { workDaysPerWeek: 5, targetHours: 8 },
  previous: [],
  leave: {},
  plans: [
    { from: "2026-01-05", region: "BW", minutes: [450, 480, 0, 360, 240, 120, 0] },
    { from: "2026-01-12", region: "BE" },
  ],
};

describe("Work schedule", () => {
  it("uses the applicable weekday plan and restores preferences on the next effective date", () => {
    const target = (key: string) => getDayTarget(new Date(key + "T12:00:00"), calendar).targetMs / hour;
    expect(target("2026-01-02")).toBe(8);
    expect(target("2026-01-05")).toBe(7.5);
    expect(target("2026-01-07")).toBe(0);
    expect(target("2026-01-10")).toBe(2);
    expect(target("2026-01-12")).toBe(8);
  });

  it("credits holiday work and uses the same targets for the week and overtime", () => {
    const sessions = [{ id: "1", start: "2026-01-06T08:00:00", end: "2026-01-06T11:00:00" }];
    const now = new Date("2026-01-12T08:00:00");
    const result = getBalance(sessions, calendar, { start: "2026-01-05", openingMs: 0, adjustments: [] }, now);
    const week = getWeekSummary(sessions, new Date("2026-01-05T00:00:00"), calendar, now);
    expect(week.targetMs).toBe(19.5 * hour);
    expect(result.days[1]).toMatchObject({ leave: "Public Holiday", credit: 3 * hour, missing: false });
    expect(week.delta).toBe(-16.5 * hour);
    expect(result.balance).toBe(week.delta);
  });

  it("respects manual overrides without changing the state calendar", () => {
    const day = new Date("2026-01-06T12:00:00");
    expect(getDayTarget(day, { ...calendar, leave: { "2026-01-06": "Regular Workday" } }).targetMs).toBe(8 * hour);
    expect(getDayTarget(day, { ...calendar, leave: { "2026-01-06": "Sick Day" } }).leave).toBe("Sick Day");
    expect(getDayTarget(day, calendar).leave).toBe("Public Holiday");
  });

  it("keeps time off in lieu separate from a custom day without scheduled hours", () => {
    const day = new Date("2026-01-09T12:00:00");
    const plan: WorkCalendar = { ...calendar, leave: { "2026-01-09": "Time Off in Lieu" } };
    const result = getBalance([], plan, { start: "2026-01-09", openingMs: 6 * hour, adjustments: [] }, day);
    expect(result.balance).toBe(2 * hour);
    const week = getWeekSummary(
      [],
      day,
      { ...calendar, plans: [{ from: "2026-01-01", region: "none", minutes: [0, 0, 0, 0, 0, 0, 0] }] },
      day,
    );
    expect(week.targetMs).toBe(0);
    expect(week.days).toHaveLength(0);
  });

  it("recognizes movable holidays in every state, and excludes municipal exceptions", () => {
    for (const region of Object.keys(regions) as (keyof typeof regions)[]) {
      expect(Boolean(holidayName("2026-04-06", region))).toBe(region !== "none");
    }
    expect(holidayName("2026-11-18", "SN")).toBeTruthy();
    expect(holidayName("2026-11-18", "BE")).toBeUndefined();
    expect(holidayName("2026-08-15", "BY")).toBeUndefined();
    expect(holidayName("2026-08-15", "SL")).toBeTruthy();
  });
});
