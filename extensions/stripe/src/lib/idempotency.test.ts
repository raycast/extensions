import { describe, expect, it } from "vitest";
import { createIdempotencyKey } from "@src/lib/idempotency";

const UUID_V4 = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

describe("createIdempotencyKey", () => {
  it("prefixes a v4 UUID with the extension and scope", () => {
    expect(createIdempotencyKey("refund")).toMatch(new RegExp(`^raycast-stripe-refund-${UUID_V4}$`));
  });

  it("returns a new key every call", () => {
    expect(createIdempotencyKey("coupon")).not.toBe(createIdempotencyKey("coupon"));
  });

  it("stays well under Stripe's 255 character limit", () => {
    expect(createIdempotencyKey("payment-link").length).toBeLessThan(255);
  });

  it("rejects scopes with unsafe characters", () => {
    expect(() => createIdempotencyKey("Refund Now")).toThrow();
    expect(() => createIdempotencyKey("")).toThrow();
  });
});
