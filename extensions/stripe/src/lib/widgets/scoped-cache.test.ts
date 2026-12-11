import { describe, expect, it } from "vitest";
import { ErrorScopes, WIDGET_CACHE_VERSION, readEnvelope } from "@src/lib/widgets/scoped-cache";
import { isVolumeSummary, isVolumeSummaryFor, summarizeVolume } from "@src/lib/widgets/volume";
import { isBalanceSummary } from "@src/lib/widgets/balance";
import { classifyWidgetError } from "@src/lib/widgets/errors";

const volume = summarizeVolume([], [], 0);
const envelope = (overrides: object = {}) => ({
  widget: "volume",
  version: WIDGET_CACHE_VERSION,
  scope: "p:live:fp",
  updatedAt: 1,
  value: volume,
  ...overrides,
});

describe("readEnvelope", () => {
  it("returns data cached by this widget for this scope", () => {
    expect(readEnvelope(envelope(), { widget: "volume", scope: "p:live:fp" }, isVolumeSummary)?.value).toEqual(volume);
  });

  it("drops another widget's data even when the cache key coincides", () => {
    // Volume and Balance run the same data hook: in a dev build their cache keys can coincide.
    expect(readEnvelope(envelope(), { widget: "balance", scope: "p:live:fp" }, isBalanceSummary)).toBeUndefined();
    // Data written before the widget name was stored: no name, so dropped.
    expect(
      readEnvelope(
        { scope: "p:live:fp", updatedAt: 1, value: volume },
        { widget: "volume", scope: "p:live:fp" },
        isVolumeSummary,
      ),
    ).toBeUndefined();
  });

  it("drops data for another scope, from another build, or of the wrong shape", () => {
    const expected = { widget: "volume" as const, scope: "p:live:fp" };
    expect(readEnvelope(envelope({ scope: "p:test:fp" }), expected, isVolumeSummary)).toBeUndefined();
    expect(readEnvelope(envelope({ version: WIDGET_CACHE_VERSION - 1 }), expected, isVolumeSummary)).toBeUndefined();
    expect(readEnvelope(envelope({ value: [{ id: "dp_1" }] }), expected, isVolumeSummary)).toBeUndefined();
    expect(readEnvelope(envelope(), { widget: "volume", scope: undefined }, isVolumeSummary)).toBeUndefined();
    expect(readEnvelope(undefined, expected, isVolumeSummary)).toBeUndefined();
    expect(readEnvelope("text", expected, isVolumeSummary)).toBeUndefined();
  });

  it("never shows another period's numbers after the period preference changes", () => {
    // The widget appends the period to the target's scope; the value also says which period it is for.
    const week = summarizeVolume([], [], 0, { period: "week" });
    const cached = envelope({ scope: "p:live:fp:week", value: week });
    expect(readEnvelope(cached, { widget: "volume", scope: "p:live:fp:month" }, isVolumeSummary)).toBeUndefined();
    expect(
      readEnvelope(cached, { widget: "volume", scope: "p:live:fp:week" }, isVolumeSummaryFor("week")),
    ).toBeDefined();
    expect(
      readEnvelope(cached, { widget: "volume", scope: "p:live:fp:week" }, isVolumeSummaryFor("month")),
    ).toBeUndefined();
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

  it("keeps Error instances as they are and wraps anything else in an Error", () => {
    const scopes = new ErrorScopes();
    const error = new Error("offline");
    expect(scopes.record(error, "s")).toBe(error);
    const stripeError = { type: "StripeAuthenticationError", statusCode: 401 };
    const wrappedObject = scopes.record(stripeError, "s");
    expect(wrappedObject).toBeInstanceOf(Error);
    expect(classifyWidgetError(wrappedObject)).toBe("auth");
    const wrapped = scopes.record("boom", "s");
    expect(wrapped).toBeInstanceOf(Error);
    expect(scopes.pick(wrapped, "s")).toBe(wrapped);
  });

  it("ignores errors it never recorded", () => {
    expect(new ErrorScopes().pick(new Error("x"), "s")).toBeUndefined();
    expect(new ErrorScopes().pick(undefined, "s")).toBeUndefined();
  });
});
