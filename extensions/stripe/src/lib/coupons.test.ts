import { describe, expect, it } from "vitest";
import { parseCurrencyCode, parseDurationInMonths, parseMaxRedemptions, parsePercentOff } from "@src/lib/coupons";

describe("parsePercentOff", () => {
  it("accepts values above 0 up to 100 with at most 2 decimals", () => {
    expect(parsePercentOff("25")).toEqual({ ok: true, value: 25 });
    expect(parsePercentOff(" 12.5 ")).toEqual({ ok: true, value: 12.5 });
    expect(parsePercentOff("0.01")).toEqual({ ok: true, value: 0.01 });
    expect(parsePercentOff("100")).toEqual({ ok: true, value: 100 });
  });

  it("rejects zero, over 100, too many decimals and non-decimal notation", () => {
    for (const input of ["", "0", "0.00", "100.01", "101", "12.345", "-5", "1e1", "0x10", "abc", undefined]) {
      expect(parsePercentOff(input).ok).toBe(false);
    }
  });
});

describe("parseMaxRedemptions", () => {
  it("is undefined when empty", () => {
    expect(parseMaxRedemptions("")).toEqual({ ok: true, value: undefined });
    expect(parseMaxRedemptions(undefined)).toEqual({ ok: true, value: undefined });
  });

  it("accepts whole numbers of at least 1", () => {
    expect(parseMaxRedemptions("100")).toEqual({ ok: true, value: 100 });
  });

  it("rejects 0, decimals, signs and other notation instead of truncating", () => {
    for (const input of ["0", "1.5", "-3", "1e3", "0x10", "10abc"]) {
      expect(parseMaxRedemptions(input).ok).toBe(false);
    }
  });
});

describe("parseDurationInMonths", () => {
  it("is required", () => {
    expect(parseDurationInMonths("").ok).toBe(false);
    expect(parseDurationInMonths(undefined).ok).toBe(false);
  });

  it("accepts whole numbers of at least 1 and rejects the rest", () => {
    expect(parseDurationInMonths("3")).toEqual({ ok: true, value: 3 });
    for (const input of ["0", "2.5", "-1", "3 months"]) {
      expect(parseDurationInMonths(input).ok).toBe(false);
    }
  });
});

describe("parseCurrencyCode", () => {
  it("lowercases 3-letter codes and rejects others", () => {
    expect(parseCurrencyCode(" USD ")).toEqual({ ok: true, value: "usd" });
    expect(parseCurrencyCode("US").ok).toBe(false);
    expect(parseCurrencyCode("US1").ok).toBe(false);
  });
});
