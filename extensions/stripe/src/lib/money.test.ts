import { describe, expect, it } from "vitest";
import {
  formatAmount,
  formatAmountPlain,
  getCurrencyExponent,
  parseMajorAmount,
  toMajorUnits,
  toMinorUnits,
} from "@src/lib/money";

const L = "en-US";

describe("getCurrencyExponent", () => {
  it.each([
    ["usd", 2],
    ["EUR", 2],
    ["chf", 2],
    ["jpy", 0],
    ["KRW", 0],
    ["kwd", 3],
    ["bhd", 3],
  ])("%s -> %i", (currency, exponent) => expect(getCurrencyExponent(currency)).toBe(exponent));
});

describe("toMajorUnits / toMinorUnits", () => {
  it("round-trips two, zero and three decimal currencies", () => {
    expect(toMajorUnits(1050, "usd")).toBe(10.5);
    expect(toMajorUnits(1000, "jpy")).toBe(1000);
    expect(toMajorUnits(1234, "kwd")).toBe(1.234);
    expect(toMinorUnits(10.5, "usd")).toBe(1050);
    expect(toMinorUnits(1000, "jpy")).toBe(1000);
    expect(toMinorUnits(1.234, "kwd")).toBe(1234);
  });
  it("avoids float drift", () => {
    expect(toMinorUnits(19.99, "usd")).toBe(1999);
    expect(toMinorUnits(0.29, "eur")).toBe(29);
    expect(toMinorUnits(-19.99, "usd")).toBe(-1999);
  });
});

describe("formatAmount", () => {
  it("formats two-decimal currencies", () => {
    expect(formatAmount(123456, "usd", { locale: L })).toBe("$1,234.56");
    expect(formatAmount(0, "usd", { locale: L })).toBe("$0.00");
    expect(formatAmount(-500, "usd", { locale: L })).toBe("-$5.00");
  });
  it("leaves out a zero fraction only when asked and only when it is zero", () => {
    expect(formatAmount(4900, "usd", { locale: L, trimZeroFraction: true })).toBe("$49");
    expect(formatAmount(4990, "usd", { locale: L, trimZeroFraction: true })).toBe("$49.90");
    expect(formatAmount(4905, "usd", { locale: L, trimZeroFraction: true })).toBe("$49.05");
    expect(formatAmount(12000, "kwd", { locale: L, trimZeroFraction: true }).replace(/\s/g, " ")).toBe("KWD 12");
    expect(formatAmount(4900, "usd", { locale: L })).toBe("$49.00");
  });
  it("does not divide zero-decimal currencies by 100", () => {
    expect(formatAmount(1000, "jpy", { locale: L })).toBe("¥1,000");
  });
  it("keeps three decimals", () => {
    expect(formatAmount(1234, "kwd", { locale: L })).toMatch(/1\.234/);
  });
  it("shows an explicit sign when asked", () => {
    expect(formatAmount(500, "usd", { locale: L, signDisplay: true })).toBe("+$5.00");
    expect(formatAmount(-500, "usd", { locale: L, signDisplay: true })).toBe("-$5.00");
  });
  it("supports compact notation", () => {
    expect(formatAmount(1243000, "usd", { locale: L, compact: true })).toBe("$12.4K");
  });
  it("falls back for unknown codes", () => {
    expect(formatAmount(1050, "zzz", { locale: L })).toMatch(/10\.50/);
  });
});

describe("formatAmountPlain", () => {
  it("is copy friendly", () => {
    expect(formatAmountPlain(123456, "usd")).toBe("1234.56");
    expect(formatAmountPlain(1000, "jpy")).toBe("1000");
    expect(formatAmountPlain(1234, "kwd")).toBe("1.234");
  });
});

describe("parseMajorAmount", () => {
  it("parses plain and correctly grouped amounts without rounding", () => {
    expect(parseMajorAmount("12.5", "usd")).toEqual({ ok: true, amount: 1250 });
    expect(parseMajorAmount("1250", "usd")).toEqual({ ok: true, amount: 125000 });
    expect(parseMajorAmount("1,250.00", "usd")).toEqual({ ok: true, amount: 125000 });
    expect(parseMajorAmount("1,000,000", "jpy")).toEqual({ ok: true, amount: 1000000 });
    expect(parseMajorAmount(" 1.234 ", "kwd")).toEqual({ ok: true, amount: 1234 });
    expect(parseMajorAmount("0.29", "usd")).toEqual({ ok: true, amount: 29 });
  });

  it("rejects commas used as decimal separators or bad grouping", () => {
    for (const input of ["12,50", "1,2,3", "1,25", "12,5000", ",100"]) {
      const result = parseMajorAmount(input, "usd");
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain('Use "." for decimals');
    }
  });

  it("rejects more decimals than the currency has instead of rounding", () => {
    expect(parseMajorAmount("10.005", "usd")).toEqual({ ok: false, error: "Use at most 2 decimals" });
    expect(parseMajorAmount("10.5", "jpy")).toEqual({ ok: false, error: "JPY has no decimals" });
    expect(parseMajorAmount("1.2345", "kwd")).toEqual({ ok: false, error: "Use at most 3 decimals" });
  });

  it("rejects empty, zero, negative, exponent and hex input", () => {
    for (const input of ["", "  ", "0", "0.00", "-1", "1e3", "0x10", "abc", ".5", "5.", "Infinity"]) {
      expect(parseMajorAmount(input, "usd").ok).toBe(false);
    }
  });
});
