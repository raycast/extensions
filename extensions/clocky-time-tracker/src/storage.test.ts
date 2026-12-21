import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAccount, getLeave, getSessions, getWorkCalendar, withDataLock, setLeave } from "./storage";
import { getDayTarget } from "./utils";

const { values, preferences } = vi.hoisted(() => ({
  values: new Map<string, string>(),
  preferences: { supportPath: "", targetWeeklyHours: "40", workDaysPerWeek: "5" },
}));

vi.mock("@raycast/api", () => ({
  environment: preferences,
  getPreferenceValues: () => preferences,
  LocalStorage: {
    getItem: async (key: string) => values.get(key),
    setItem: async (key: string, value: string) => values.set(key, value),
  },
}));

describe("Clocky storage", () => {
  beforeEach(async () => {
    preferences.supportPath = await mkdtemp(join(tmpdir(), "clocky-storage-"));
    values.clear();
    preferences.targetWeeklyHours = "40";
    preferences.workDaysPerWeek = "5";
  });

  afterEach(() => rm(preferences.supportPath, { recursive: true, force: true }));

  it("preserves old vacation markers and keeps removed markers from reappearing", async () => {
    values.set("clocky.vacationDays", JSON.stringify(["2026-09-07", "2026-09-08"]));
    expect(await getLeave()).toEqual({ "2026-09-07": "Vacation", "2026-09-08": "Vacation" });
    await setLeave("2026-09-07", "Sick Day");
    await setLeave("2026-09-08");
    expect(await getLeave()).toEqual({ "2026-09-07": "Sick Day" });
    await setLeave("2026-09-07");
    expect(await getLeave()).toEqual({});
  });

  it("persists the opening balance and adjustments separately from Sessions", async () => {
    const sessions = [{ id: "1", start: "2026-09-07T08:00:00" }];
    values.set("clocky.sessions", JSON.stringify(sessions));
    expect(await getAccount()).toBeUndefined();
    const account = {
      start: "2026-09-07",
      openingMs: -3600000,
      adjustments: [{ id: "1", date: "2026-09-07", kind: "Correction" as const, amountMs: 1800000, note: "Carryover" }],
    };
    await withDataLock(({ saveAccount }) => saveAccount(account));
    expect(await getAccount()).toEqual(account);
    expect(await getSessions()).toEqual(sessions);
  });

  it("keeps earlier work schedules when weekly preferences change", async () => {
    const monday = new Date("2026-09-07T10:00:00");
    const tuesday = new Date("2026-09-08T10:00:00");
    vi.useFakeTimers();
    try {
      vi.setSystemTime(monday);
      await getWorkCalendar();
      vi.setSystemTime(tuesday);
      preferences.targetWeeklyHours = "37,5";
      await getWorkCalendar();
      const calendar = await getWorkCalendar();
      expect(getDayTarget(monday, calendar).targetMs).toBe(8 * 3_600_000);
      expect(getDayTarget(tuesday, calendar).targetMs).toBe(7.5 * 3_600_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not turn unreadable session data into a history of missed work", async () => {
    values.set("clocky.sessions", "[");
    await expect(getSessions()).rejects.toThrow();
  });
});
