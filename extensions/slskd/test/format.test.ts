import { describe, expect, it } from "vitest";
import {
  basename,
  dirname,
  formatBytes,
  formatCount,
  formatPercent,
  formatRatio,
  formatSeconds,
  formatSpeed,
  parseTimeSpan,
  splitBytes,
} from "../src/lib/format";

describe("splitBytes", () => {
  it.each([
    [0, { value: "0", unit: "B" }],
    [-5, { value: "0", unit: "B" }],
    [Number.NaN, { value: "0", unit: "B" }],
    [512, { value: "512", unit: "B" }],
    [1024, { value: "1", unit: "KB" }],
    [1536, { value: "1.5", unit: "KB" }],
    [5_583_457_484, { value: "5.2", unit: "GB" }],
    [1024 ** 6, { value: "1024", unit: "PB" }],
  ])("splits %d bytes", (bytes, expected) => {
    expect(splitBytes(bytes)).toEqual(expected);
  });

  it("honors the number of decimals", () => {
    expect(splitBytes(1234567, 2)).toEqual({ value: "1.18", unit: "MB" });
  });
});

describe("formatBytes / formatSpeed / formatCount", () => {
  it("joins value and unit", () => {
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(0)).toBe("0 B");
  });

  it("adds /s for speeds", () => {
    expect(formatSpeed(2048)).toBe("2 KB/s");
  });

  it("rounds counts and groups thousands", () => {
    expect(formatCount(1234567.4)).toBe("1,234,567");
  });
});

describe("formatSeconds", () => {
  it.each([
    [0, "0s"],
    [Number.NaN, "0s"],
    [0.5, "<1s"],
    [8, "8s"],
    [252, "4m 12s"],
    [7500, "2h 5m"],
    [90_000, "1d 1h"],
  ])("formats %d seconds as %s", (seconds, expected) => {
    expect(formatSeconds(seconds)).toBe(expected);
  });
});

describe("parseTimeSpan", () => {
  it("parses hh:mm:ss with fractions", () => {
    expect(parseTimeSpan("01:02:03.5000000")).toBe(3723.5);
  });

  it("parses a day prefix", () => {
    expect(parseTimeSpan("2.01:00:00")).toBe(176_400);
  });

  it("trims whitespace", () => {
    expect(parseTimeSpan(" 00:00:10 ")).toBe(10);
  });

  it.each([undefined, "", "abc", "10:00"])("returns undefined for %j", (value) => {
    expect(parseTimeSpan(value)).toBeUndefined();
  });
});

describe("formatRatio", () => {
  it("shows a dash when there is no ratio", () => {
    expect(formatRatio(undefined)).toBe("—");
    expect(formatRatio(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("uses two decimals below 100 and none above", () => {
    expect(formatRatio(1.234)).toBe("1.23");
    expect(formatRatio(150.4)).toBe("150");
  });
});

describe("formatPercent", () => {
  it.each([
    [5, "5%"],
    [2.5, "2.5%"],
    [12.6, "13%"],
    [100, "100%"],
  ])("formats %d as %s", (value, expected) => {
    expect(formatPercent(value)).toBe(expected);
  });
});

describe("basename / dirname", () => {
  it("handles backslash paths", () => {
    expect(basename("Music\\Artist\\song.mp3")).toBe("song.mp3");
    expect(dirname("Music\\Artist\\song.mp3")).toBe("Music\\Artist");
  });

  it("handles slash paths", () => {
    expect(basename("a/b/c.flac")).toBe("c.flac");
    expect(dirname("a/b/c.flac")).toBe("a/b");
  });

  it("handles bare file names", () => {
    expect(basename("song.mp3")).toBe("song.mp3");
    expect(dirname("song.mp3")).toBe("");
  });

  it("falls back to the whole path when it ends in a separator", () => {
    expect(basename("Music\\")).toBe("Music\\");
  });
});
