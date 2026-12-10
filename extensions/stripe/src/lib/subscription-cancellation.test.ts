import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { getCancellationState, getResumeParams } from "@src/lib/subscription-cancellation";

const sub = (fields: Partial<Pick<Stripe.Subscription, "status" | "cancel_at" | "cancel_at_period_end">>) => ({
  status: "active" as Stripe.Subscription.Status,
  cancel_at: null,
  cancel_at_period_end: false,
  ...fields,
});

describe("getCancellationState", () => {
  it("is active when nothing is scheduled", () => {
    expect(getCancellationState(sub({}), 1_700_000_000)).toEqual({ kind: "active" });
    expect(getCancellationState(sub({ status: "past_due" }), null)).toEqual({ kind: "active" });
  });

  it("is scheduled at period end, using cancel_at when Stripe filled it in", () => {
    expect(getCancellationState(sub({ cancel_at_period_end: true }), 1_700_000_000)).toEqual({
      kind: "scheduled",
      cancelAt: 1_700_000_000,
    });
    expect(getCancellationState(sub({ cancel_at_period_end: true, cancel_at: 1_800_000_000 }), 1_700_000_000)).toEqual({
      kind: "scheduled",
      cancelAt: 1_800_000_000,
    });
  });

  it("is scheduled when only cancel_at is set", () => {
    expect(getCancellationState(sub({ cancel_at: 1_800_000_000 }), null)).toEqual({
      kind: "scheduled",
      cancelAt: 1_800_000_000,
    });
  });

  it("is ended for canceled and expired subscriptions", () => {
    expect(getCancellationState(sub({ status: "canceled", cancel_at_period_end: true }), null)).toEqual({
      kind: "ended",
    });
    expect(getCancellationState(sub({ status: "incomplete_expired" }), null)).toEqual({ kind: "ended" });
  });
});

describe("getResumeParams", () => {
  it("clears cancel_at_period_end or cancel_at", () => {
    expect(getResumeParams(sub({ cancel_at_period_end: true, cancel_at: 1 }))).toEqual({ cancel_at_period_end: false });
    expect(getResumeParams(sub({ cancel_at: 1 }))).toEqual({ cancel_at: "" });
  });
});
