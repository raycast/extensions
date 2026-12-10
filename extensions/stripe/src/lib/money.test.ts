import { describe, expect, it } from "vitest";
import { formatAmount, formatAmountPlain, getCurrencyExponent, toMajorUnits, toMinorUnits } from "@src/lib/money";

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
