import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  averageSwitchesExcludingToday,
  datesInSevenDayWindow,
  formatDuration,
  generateVerdict,
  getPast7Days,
  inclusiveDayCount,
  localDateString,
  sevenDayWindow,
  type DayMetrics,
} from "../src/today-window.ts";

function naiveMillisecondWindow(now: Date): string[] {
  const dates: string[] = [];
  for (let i = 6; i >= 0; i--) {
    dates.push(localDateString(new Date(now.getTime() - i * 86_400_000)));
  }
  return dates;
}

const TZ = "Europe/Amsterdam";

function metrics(localDate: string, switches: number, activeSeconds = 1): DayMetrics {
  return {
    localDate,
    activeSeconds,
    deepWorkSeconds: 0,
    contextSwitchCount: switches,
  };
}

describe("sevenDayWindow", () => {
  it("covers a true 7-day inclusive range", () => {
    const window = sevenDayWindow(new Date(2026, 9, 25, 12, 0, 0));
    assert.equal(window.startDate, "2026-10-19");
    assert.equal(window.endDate, "2026-10-25");
    assert.equal(inclusiveDayCount(window.startDate, window.endDate), 7);
  });
});

describe("sevenDayWindow timezone edges", () => {
  const previousTZ = process.env.TZ;

  before(() => {
    process.env.TZ = TZ;
  });

  after(() => {
    if (previousTZ === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = previousTZ;
    }
  });

  it("handles midnight rollover", () => {
    const atMidnight = sevenDayWindow(new Date(2026, 9, 25, 0, 0, 0));
    assert.equal(atMidnight.startDate, "2026-10-19");
    assert.equal(atMidnight.endDate, "2026-10-25");
    const beforeMidnight = sevenDayWindow(new Date(2026, 9, 24, 23, 59, 59));
    assert.equal(beforeMidnight.startDate, "2026-10-18");
    assert.equal(beforeMidnight.endDate, "2026-10-24");
  });

  it("handles month rollover", () => {
    const window = sevenDayWindow(new Date(2026, 10, 1, 12, 0, 0));
    assert.equal(window.startDate, "2026-10-26");
    assert.equal(window.endDate, "2026-11-01");
    assert.equal(inclusiveDayCount(window.startDate, window.endDate), 7);
  });

  it("handles year rollover", () => {
    const window = sevenDayWindow(new Date(2027, 0, 1, 12, 0, 0));
    assert.equal(window.startDate, "2026-12-26");
    assert.equal(window.endDate, "2027-01-01");
    assert.equal(inclusiveDayCount(window.startDate, window.endDate), 7);
  });

  it("keeps a 7-day window on the 25 Oct DST day", () => {
    const now = new Date(2026, 9, 25, 2, 30, 0);
    const window = sevenDayWindow(now);
    assert.equal(window.startDate, "2026-10-19");
    assert.equal(window.endDate, "2026-10-25");
    assert.equal(inclusiveDayCount(window.startDate, window.endDate), 7);
    assert.deepEqual(datesInSevenDayWindow(now), [
      "2026-10-19",
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
      "2026-10-24",
      "2026-10-25",
    ]);
  });

  it("keeps a 7-day window on the 29 Mar spring-forward day", () => {
    const now = new Date(2026, 2, 29, 2, 30, 0);
    const window = sevenDayWindow(now);
    assert.equal(window.startDate, "2026-03-23");
    assert.equal(window.endDate, "2026-03-29");
    assert.equal(inclusiveDayCount(window.startDate, window.endDate), 7);
    assert.deepEqual(datesInSevenDayWindow(now), [
      "2026-03-23",
      "2026-03-24",
      "2026-03-25",
      "2026-03-26",
      "2026-03-27",
      "2026-03-28",
      "2026-03-29",
    ]);
  });

  it("disagrees with naive millisecond subtraction after 29 Mar spring-forward", () => {
    const now = new Date(2026, 2, 30, 0, 30, 0);
    const calendar = datesInSevenDayWindow(now);
    const naive = naiveMillisecondWindow(now);
    assert.deepEqual(calendar, [
      "2026-03-24",
      "2026-03-25",
      "2026-03-26",
      "2026-03-27",
      "2026-03-28",
      "2026-03-29",
      "2026-03-30",
    ]);
    assert.notDeepEqual(naive, calendar);
  });
});

describe("getPast7Days", () => {
  it("uses the same window as sevenDayWindow", () => {
    const now = new Date(2026, 9, 25, 12, 0, 0);
    const window = sevenDayWindow(now);
    const days = getPast7Days([], metrics(window.endDate, 2), now);
    assert.equal(days[0]?.dateStr, window.startDate);
    assert.equal(days[days.length - 1]?.dateStr, window.endDate);
    assert.equal(days.length, 7);
    assert.deepEqual(
      days.map((day) => day.dateStr),
      datesInSevenDayWindow(now),
    );
  });

  it("stays on one date when the same now is passed across midnight", () => {
    const beforeMidnight = new Date(2026, 9, 25, 23, 59, 59);
    const afterMidnight = new Date(2026, 9, 26, 0, 0, 1);
    const before = getPast7Days([], metrics("2026-10-25", 1), beforeMidnight);
    const after = getPast7Days([], metrics("2026-10-26", 1), afterMidnight);
    assert.deepEqual(
      before.map((day) => day.dateStr),
      datesInSevenDayWindow(beforeMidnight),
    );
    assert.deepEqual(
      after.map((day) => day.dateStr),
      datesInSevenDayWindow(afterMidnight),
    );
    assert.notDeepEqual(
      before.map((day) => day.dateStr),
      after.map((day) => day.dateStr),
    );
  });
});

describe("averageSwitchesExcludingToday", () => {
  it("excludes today from the baseline", () => {
    const now = new Date(2026, 9, 25, 12, 0, 0);
    const days = getPast7Days(
      [metrics("2026-10-19", 2), metrics("2026-10-20", 4)],
      metrics("2026-10-25", 10),
      now,
    );
    const { avgSwitches, baselineCount } = averageSwitchesExcludingToday(days);
    assert.equal(baselineCount, 2);
    assert.equal(avgSwitches, 3);
  });

  it("counts recorded zero-switch days in the baseline", () => {
    const now = new Date(2026, 9, 25, 12, 0, 0);
    const days = getPast7Days(
      [metrics("2026-10-19", 0), metrics("2026-10-20", 10)],
      metrics("2026-10-25", 3),
      now,
    );
    const { avgSwitches, baselineCount } = averageSwitchesExcludingToday(days);
    assert.equal(baselineCount, 2);
    assert.equal(avgSwitches, 5);
  });

  it("treats recorded all-zero history as history", () => {
    const now = new Date(2026, 9, 25, 12, 0, 0);
    const days = getPast7Days([metrics("2026-10-19", 0)], metrics("2026-10-25", 0), now);
    const { avgSwitches, baselineCount } = averageSwitchesExcludingToday(days);
    assert.equal(baselineCount, 1);
    assert.equal(avgSwitches, 0);
  });

  it("has no baseline when only today has switches", () => {
    const now = new Date(2026, 9, 25, 12, 0, 0);
    const days = getPast7Days([], metrics("2026-10-25", 10), now);
    const { avgSwitches, baselineCount } = averageSwitchesExcludingToday(days);
    assert.equal(baselineCount, 0);
    assert.equal(avgSwitches, 0);
  });
});

describe("generateVerdict", () => {
  it("uses the approved empty and personal-best copy", () => {
    assert.equal(
      generateVerdict(0, 0, 0, 0, false),
      "Ready when you are. Start a workspace or begin some deep work.",
    );
    assert.equal(
      generateVerdict(2, 4, 1800, 1800, true),
      `${formatDuration(1800)} of deep work today. Your best day in the last 7 days.`,
    );
    assert.equal(
      generateVerdict(3, 8, 600, 1800, true),
      "3 switches today, against your average of 8. A focused day.",
    );
    assert.equal(
      generateVerdict(12, 8, 600, 1800, true),
      "12 switches today, against your average of 8. More context switching than usual.",
    );
    assert.equal(
      generateVerdict(9, 8, 600, 1800, true),
      "9 switches today, against your average of 8. A steady day.",
    );
  });
});
