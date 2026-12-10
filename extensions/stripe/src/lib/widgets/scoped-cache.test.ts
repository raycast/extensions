import { describe, expect, it } from "vitest";
import { ErrorScopes, WIDGET_CACHE_VERSION, readEnvelope } from "@src/lib/widgets/scoped-cache";
import { isTodaySummary, summarizeToday } from "@src/lib/widgets/today";
import { isBalanceSummary } from "@src/lib/widgets/balance";
import { isAttentionRows } from "@src/lib/widgets/needs-attention";

const today = summarizeToday([], [], 0);
const envelope = (overrides: object = {}) => ({
  widget: "today",
  version: WIDGET_CACHE_VERSION,
  scope: "p:live:fp",
  updatedAt: 1,
  value: today,
  ...overrides,
});

describe("readEnvelope", () => {
  it("returns data cached by this widget for this scope", () => {
    expect(readEnvelope(envelope(), { widget: "today", scope: "p:live:fp" }, isTodaySummary)?.value).toEqual(today);
  });

  it("drops another widget's data even when the cache key coincides", () => {
    // Balance and Needs Attention run the same data hook: in a dev build their cache keys can coincide.
    expect(readEnvelope(envelope(), { widget: "balance", scope: "p:live:fp" }, isBalanceSummary)).toBeUndefined();
    expect(
      readEnvelope(envelope(), { widget: "needs-attention", scope: "p:live:fp" }, isAttentionRows),
    ).toBeUndefined();
    // Data written before the widget name was stored: no name, so dropped.
    expect(
      readEnvelope(
        { scope: "p:live:fp", updatedAt: 1, value: today },
        { widget: "today", scope: "p:live:fp" },
        isTodaySummary,
      ),
    ).toBeUndefined();
  });

  it("drops data for another scope, from another build, or of the wrong shape", () => {
    const expected = { widget: "today" as const, scope: "p:live:fp" };
    expect(readEnvelope(envelope({ scope: "p:test:fp" }), expected, isTodaySummary)).toBeUndefined();
    expect(readEnvelope(envelope({ version: WIDGET_CACHE_VERSION - 1 }), expected, isTodaySummary)).toBeUndefined();
    expect(readEnvelope(envelope({ value: [{ id: "dp_1" }] }), expected, isTodaySummary)).toBeUndefined();
    expect(readEnvelope(envelope(), { widget: "today", scope: undefined }, isTodaySummary)).toBeUndefined();
    expect(readEnvelope(undefined, expected, isTodaySummary)).toBeUndefined();
    expect(readEnvelope("text", expected, isTodaySummary)).toBeUndefined();
  });
});

describe("ErrorScopes", () => {
  it("shows an error only under the scope whose load failed", () => {
    const scopes = new ErrorScopes();
    const error = scopes.record(new Error("offline"), "a:live:fp");
    expect(scopes.pick(error, "a:live:fp")).toBe(error);
    // The user switched to another account: the old account's error is not shown under it.
    expect(scopes.pick(error, "b:live:fp")).toBeUndefined();
    expect(scopes.pick(error, undefined)).toBeUndefined();
  });

  it("keeps error objects as they are and wraps anything else", () => {
    const scopes = new ErrorScopes();
    const stripeError = { type: "StripeAuthenticationError", statusCode: 401 };
    expect(scopes.record(stripeError, "s")).toBe(stripeError);
    const wrapped = scopes.record("boom", "s");
    expect(wrapped).toBeInstanceOf(Error);
    expect(scopes.pick(wrapped, "s")).toBe(wrapped);
  });

  it("ignores errors it never recorded", () => {
    expect(new ErrorScopes().pick(new Error("x"), "s")).toBeUndefined();
    expect(new ErrorScopes().pick(undefined, "s")).toBeUndefined();
  });
});
