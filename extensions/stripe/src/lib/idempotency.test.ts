import { describe, expect, it } from "vitest";
import { createIdempotencyKey, createIdempotencyKeyStore } from "@src/lib/idempotency";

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

describe("createIdempotencyKeyStore", () => {
  it("reuses the key for the same request until it succeeds", () => {
    const store = createIdempotencyKeyStore("refund");
    const first = store.keyFor("ch_1:500:requested_by_customer");
    expect(first).toMatch(new RegExp(`^raycast-stripe-refund-${UUID_V4}$`));
    // A retry after a timeout sends the same key, so Stripe never refunds twice.
    expect(store.keyFor("ch_1:500:requested_by_customer")).toBe(first);
    store.succeeded("ch_1:500:requested_by_customer");
    // The next, deliberate refund is a new request.
    expect(store.keyFor("ch_1:500:requested_by_customer")).not.toBe(first);
  });

  it("gives a different request its own key", () => {
    const store = createIdempotencyKeyStore("refund");
    const a = store.keyFor("ch_1:500:requested_by_customer");
    expect(store.keyFor("ch_1:400:requested_by_customer")).not.toBe(a);
    expect(store.keyFor("ch_2:500:requested_by_customer")).not.toBe(a);
    expect(store.keyFor("ch_1:500:requested_by_customer")).toBe(a);
  });

  it("keeps stores independent", () => {
    expect(createIdempotencyKeyStore("refund").keyFor("x")).not.toBe(createIdempotencyKeyStore("refund").keyFor("x"));
  });

  it("rejects scopes with unsafe characters", () => {
    expect(() => createIdempotencyKeyStore("Refund Now")).toThrow();
  });
});
