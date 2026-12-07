import { describe, expect, it } from "vitest";
import {
  accountMetricText,
  formatBytes,
  formatCount,
  formatStorage,
  formatUsage,
  labelFromKey,
  postMetricRows,
  usageFraction,
} from "./stats";

describe("formatCount", () => {
  it("keeps small numbers exact and shortens large ones", () => {
    expect(formatCount(9_999)).toBe("9,999");
    expect(formatCount(12_345)).toBe("12.3K");
    expect(formatCount(2_500_000)).toBe("2.5M");
  });
});

describe("postMetricRows", () => {
  it("lists the four totals, then platform extras with readable labels", () => {
    expect(
      postMetricRows({ views: 1200, likes: 30, comments: 4, shares: 2, extraMetrics: { watchTimeMinutes: 90 } }),
    ).toEqual([
      { label: "Views", value: "1,200" },
      { label: "Likes", value: "30" },
      { label: "Comments", value: "4" },
      { label: "Shares", value: "2" },
      { label: "Watch Time Minutes", value: "90" },
    ]);
  });
});

describe("accountMetricText", () => {
  it("shows the change since the start of the window", () => {
    expect(accountMetricText({ value: 1500, valueAtStart: 1450 })).toBe("1,500 (+50)");
    expect(accountMetricText({ value: 1400, valueAtStart: 1450 })).toBe("1,400 (-50)");
    expect(accountMetricText({ value: 10, valueAtStart: 10 })).toBe("10 (no change)");
    expect(accountMetricText({ value: 10, valueAtStart: null })).toBe("10");
    expect(accountMetricText({ value: null, valueAtStart: null })).toBe("No data yet");
  });
});

describe("usage", () => {
  it("writes limits and fills the progress for limited resources only", () => {
    expect(formatUsage({ current: 12, limit: 100 })).toBe("12 of 100");
    expect(formatUsage({ current: 12, limit: "unlimited" })).toBe("12 (unlimited)");
    expect(usageFraction({ current: 25, limit: 100 })).toBe(0.25);
    expect(usageFraction({ current: 150, limit: 100 })).toBe(1);
    expect(usageFraction({ current: 5, limit: "unlimited" })).toBe(0);
  });

  it("formats storage", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536 * 1024)).toBe("1.5 MB");
    expect(formatStorage(1024, 1024 * 1024 * 1024)).toBe("1.0 KB of 1.0 GB");
    expect(formatStorage(1024, "unlimited")).toBe("1.0 KB (unlimited)");
  });
});

describe("labelFromKey", () => {
  it("capitalizes API labels and keys", () => {
    expect(labelFromKey("followers")).toBe("Followers");
    expect(labelFromKey("watchTimeMinutes")).toBe("Watch Time Minutes");
  });
});
