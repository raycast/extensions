import { describe, expect, it } from "vitest";
import {
  MISSING_VALUE,
  TREND_DOWN_COLOR,
  TREND_UP_COLOR,
  accuracyTrend,
  formatAccuracyTitle,
  formatWordsTitle,
  formatWpmTitle,
  updatedTooltip,
  wordsDailyAvgText,
  wpmTrend,
} from "../src/format";

describe("trend colors", () => {
  it("match TrendComparisonLabel in the PeakTock Teal theme", () => {
    expect(TREND_UP_COLOR).toBe("#38B2AC");
    expect(TREND_DOWN_COLOR).toBe("#ED8936");
  });
});

describe("wpmTrend", () => {
  it("shows the B2 mockup value for a rise", () => {
    // (84 - 79.2) / 79.2 = 6.06%
    expect(wpmTrend(84, 79.2)).toEqual({ direction: "up", text: "↗ 6% vs 7d", color: TREND_UP_COLOR });
  });

  it("shows a fall in orange with a down arrow", () => {
    expect(wpmTrend(72, 80)).toEqual({ direction: "down", text: "↘ 10% vs 7d", color: TREND_DOWN_COLOR });
  });

  it("rounds half a percent away from zero", () => {
    expect(wpmTrend(100.5, 100)?.text).toBe("↗ 1% vs 7d");
    expect(wpmTrend(99.5, 100)?.text).toBe("↘ 1% vs 7d");
  });

  it("takes the direction from the raw delta, so a small fall that rounds to 0% is down", () => {
    expect(wpmTrend(79.9, 80)).toEqual({ direction: "down", text: "↘ 0% vs 7d", color: TREND_DOWN_COLOR });
    expect(wpmTrend(80.1, 80)).toEqual({ direction: "up", text: "↗ 0% vs 7d", color: TREND_UP_COLOR });
  });

  it("reads an exact match as up, as the app does with delta >= 0", () => {
    expect(wpmTrend(80, 80)).toEqual({ direction: "up", text: "↗ 0% vs 7d", color: TREND_UP_COLOR });
  });

  it("is hidden without a baseline, a value, or with a zero baseline", () => {
    expect(wpmTrend(84, null)).toBeNull();
    expect(wpmTrend(null, 79.2)).toBeNull();
    expect(wpmTrend(84, 0)).toBeNull();
  });
});

describe("accuracyTrend", () => {
  it("shows the B2 mockup value for a fall", () => {
    expect(accuracyTrend(96.4, 96.8)).toEqual({ direction: "down", text: "↘ 0.4 pts", color: TREND_DOWN_COLOR });
  });

  it("shows a rise in teal with an up arrow", () => {
    expect(accuracyTrend(97.25, 96)).toEqual({ direction: "up", text: "↗ 1.3 pts", color: TREND_UP_COLOR });
  });

  it("takes the direction from the raw delta, so a small fall that rounds to 0.0 is down", () => {
    expect(accuracyTrend(96.78, 96.8)).toEqual({ direction: "down", text: "↘ 0.0 pts", color: TREND_DOWN_COLOR });
    expect(accuracyTrend(96.82, 96.8)).toEqual({ direction: "up", text: "↗ 0.0 pts", color: TREND_UP_COLOR });
  });

  it("reads an exact match as up", () => {
    expect(accuracyTrend(96.8, 96.8)).toEqual({ direction: "up", text: "↗ 0.0 pts", color: TREND_UP_COLOR });
  });

  it("handles a valid zero accuracy", () => {
    expect(accuracyTrend(0, 96.8)?.text).toBe("↘ 96.8 pts");
  });

  it("is hidden without a baseline or a value", () => {
    expect(accuracyTrend(96.4, null)).toBeNull();
    expect(accuracyTrend(null, 96.8)).toBeNull();
  });
});

describe("row titles", () => {
  it("format the B2 mockup values", () => {
    expect(formatWpmTitle(84)).toBe("84 WPM");
    expect(formatWordsTitle(1248)).toBe("1,248");
    expect(formatAccuracyTitle(96.4)).toBe("96.4%");
  });

  it("round to the displayed precision", () => {
    expect(formatWpmTitle(83.6)).toBe("84 WPM");
    expect(formatWordsTitle(12345.4)).toBe("12,345");
    expect(formatAccuracyTitle(100)).toBe("100.0%");
    expect(formatAccuracyTitle(0)).toBe("0.0%");
  });

  it("use the app's placeholder for a missing value", () => {
    expect(formatWpmTitle(null)).toBe(`${MISSING_VALUE} WPM`);
    expect(formatWordsTitle(null)).toBe(MISSING_VALUE);
    expect(formatAccuracyTitle(null)).toBe(MISSING_VALUE);
  });
});

describe("wordsDailyAvgText", () => {
  it("formats the daily average and hides a missing one", () => {
    expect(wordsDailyAvgText(1020)).toBe("Daily avg 1,020");
    expect(wordsDailyAvgText(1019.6)).toBe("Daily avg 1,020");
    expect(wordsDailyAvgText(null)).toBeNull();
  });
});

describe("updatedTooltip", () => {
  it("shows the stats date and the exact update time in the summary's time zone", () => {
    // 2026-12-10T13:32:05Z is 14:32:05 in Berlin.
    expect(updatedTooltip("2026-12-10", 1796909525000, "Europe/Berlin", "en-GB")).toBe(
      "Thu, 10 Dec 2026 · updated 14:32:05",
    );
  });

  it("keeps the calendar date when the time zone is far from UTC", () => {
    expect(updatedTooltip("2026-12-10", 1796909525000, "Pacific/Kiritimati", "en-GB")).toMatch(/^Thu, 10 Dec 2026 · /);
  });
});
