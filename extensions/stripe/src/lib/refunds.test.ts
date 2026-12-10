import { describe, expect, it } from "vitest";
import {
  getChargeRefundableAmount,
  getInvoicePaymentRefundableAmount,
  isRefundReason,
  parseRefundAmount,
} from "@src/lib/refunds";

describe("getChargeRefundableAmount", () => {
  it("returns the full captured amount when nothing was refunded", () => {
    expect(
      getChargeRefundableAmount({ amount: 5000, amount_captured: 5000, amount_refunded: 0, status: "succeeded" }),
    ).toBe(5000);
  });

  it("subtracts partial refunds already made", () => {
    expect(
      getChargeRefundableAmount({ amount: 5000, amount_captured: 5000, amount_refunded: 1250, status: "succeeded" }),
    ).toBe(3750);
  });

  it("returns 0 for fully refunded charges", () => {
    expect(
      getChargeRefundableAmount({
        amount: 5000,
        amount_captured: 5000,
        amount_refunded: 5000,
        refunded: true,
        status: "succeeded",
      }),
    ).toBe(0);
  });

  it("returns 0 for failed or pending charges", () => {
    expect(getChargeRefundableAmount({ amount: 5000, amount_refunded: 0, status: "failed" })).toBe(0);
    expect(getChargeRefundableAmount({ amount: 5000, amount_refunded: 0, status: "pending" })).toBe(0);
  });

  it("uses the captured amount for partially captured charges", () => {
    expect(
      getChargeRefundableAmount({ amount: 5000, amount_captured: 3000, amount_refunded: 1000, status: "succeeded" }),
    ).toBe(2000);
  });

  it("falls back to amount when amount_captured is missing and never goes negative", () => {
    expect(getChargeRefundableAmount({ amount: 800, amount_refunded: 0 })).toBe(800);
    expect(getChargeRefundableAmount({ amount: 800, amount_refunded: 900 })).toBe(0);
  });

  it("works with zero-decimal currencies (amounts are whole yen)", () => {
    expect(
      getChargeRefundableAmount({ amount: 1000, amount_captured: 1000, amount_refunded: 300, status: "succeeded" }),
    ).toBe(700);
  });
});

describe("getInvoicePaymentRefundableAmount", () => {
  const charge = { amount: 2000, amount_captured: 2000, amount_refunded: 0, status: "succeeded" };

  it("is the invoice payment amount when the charge is untouched", () => {
    expect(getInvoicePaymentRefundableAmount(2000, charge)).toBe(2000);
  });

  it("is reduced by partial refunds already made on the charge", () => {
    expect(getInvoicePaymentRefundableAmount(2000, { ...charge, amount_refunded: 500 })).toBe(1500);
  });

  it("is capped by the invoice payment when the charge is larger", () => {
    expect(getInvoicePaymentRefundableAmount(1200, charge)).toBe(1200);
  });

  it("is 0 when the charge is fully refunded", () => {
    expect(getInvoicePaymentRefundableAmount(2000, { ...charge, amount_refunded: 2000, refunded: true })).toBe(0);
  });
});

describe("parseRefundAmount", () => {
  it("converts major units to minor units", () => {
    expect(parseRefundAmount("12.50", 5000, "usd")).toEqual({ ok: true, amount: 1250 });
    expect(parseRefundAmount(" 1,000 ", 5000, "jpy")).toEqual({ ok: true, amount: 1000 });
    expect(parseRefundAmount("1.234", 5000, "kwd")).toEqual({ ok: true, amount: 1234 });
  });

  it("accepts exactly the remaining amount", () => {
    expect(parseRefundAmount("37.50", 3750, "usd")).toEqual({ ok: true, amount: 3750 });
  });

  it("rejects amounts above the remaining refundable amount", () => {
    const result = parseRefundAmount("37.51", 3750, "usd");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("37.50");
  });

  it("rejects empty, zero, negative and non-numeric input", () => {
    expect(parseRefundAmount("", 100, "usd").ok).toBe(false);
    expect(parseRefundAmount("0", 100, "usd").ok).toBe(false);
    expect(parseRefundAmount("-1", 100, "usd").ok).toBe(false);
    expect(parseRefundAmount("abc", 100, "usd").ok).toBe(false);
    expect(parseRefundAmount("1e3", 100000, "usd").ok).toBe(false);
  });

  it("rejects more decimals than the currency has", () => {
    expect(parseRefundAmount("1.5", 5000, "jpy")).toEqual({ ok: false, error: "JPY has no decimals" });
    expect(parseRefundAmount("1.005", 5000, "usd")).toEqual({ ok: false, error: "Use at most 2 decimals" });
  });
});

describe("parseRefundAmount separators", () => {
  it("treats commas only as thousands grouping", () => {
    expect(parseRefundAmount("1,250.00", 200000, "usd")).toEqual({ ok: true, amount: 125000 });
    expect(parseRefundAmount("1250", 200000, "usd")).toEqual({ ok: true, amount: 125000 });
    expect(parseRefundAmount("12.5", 200000, "usd")).toEqual({ ok: true, amount: 1250 });
  });

  it("rejects a comma used as the decimal separator instead of reading 12,50 as 1,250", () => {
    const result = parseRefundAmount("12,50", 200000, "usd");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Use "." for decimals');
  });

  it("rejects malformed grouping such as 1,2,3", () => {
    const result = parseRefundAmount("1,2,3", 200000, "usd");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Use "." for decimals');
  });
});

describe("isRefundReason", () => {
  it("accepts only reasons refunds.create takes", () => {
    expect(isRefundReason("duplicate")).toBe(true);
    expect(isRefundReason("expired_uncaptured_charge")).toBe(false);
    expect(isRefundReason(undefined)).toBe(false);
  });
});
