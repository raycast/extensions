import { describe, expect, it } from "vitest";
import { formatAddress, getStripeId, humanize, metadataEntries } from "@src/lib/mappers/shared";

describe("humanize", () => {
  it.each([
    ["requires_payment_method", "Requires Payment Method"],
    ["succeeded", "Succeeded"],
    ["american_express", "American Express"],
    ["early_fraud_warning", "Early Fraud Warning"],
    ["bankAccount", "Bank Account"],
    ["", ""],
  ])("%s -> %s", (input, output) => expect(humanize(input)).toBe(output));
});

describe("getStripeId", () => {
  it("handles ids, expanded objects and nulls", () => {
    expect(getStripeId("cus_1")).toBe("cus_1");
    expect(getStripeId({ id: "cus_2" })).toBe("cus_2");
    expect(getStripeId(null)).toBe("");
  });
});

describe("formatAddress", () => {
  it("skips empty parts", () =>
    expect(
      formatAddress({ line1: "1 Main St", line2: null, city: null, state: null, postal_code: "1000", country: "CH" }),
    ).toBe("1 Main St, 1000, CH"));
  it("returns empty for null", () => expect(formatAddress(null)).toBe(""));
});

describe("metadataEntries", () => {
  it("keeps string values", () => expect(metadataEntries({ a: "1", b: 2 })).toEqual([["a", "1"]]));
  it("ignores non-objects", () => expect(metadataEntries(undefined)).toEqual([]));
});
