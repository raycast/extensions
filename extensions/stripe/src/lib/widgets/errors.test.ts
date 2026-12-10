import { describe, expect, it } from "vitest";
import {
  canKeepCachedData,
  classifyWidgetError,
  describeErrorForLog,
  describeLoadError,
} from "@src/lib/widgets/errors";

describe("classifyWidgetError", () => {
  it("recognises Stripe's error types and status codes", () => {
    expect(classifyWidgetError({ type: "StripeAuthenticationError" })).toBe("auth");
    expect(classifyWidgetError({ statusCode: 401 })).toBe("auth");
    expect(classifyWidgetError({ type: "StripePermissionError" })).toBe("permission");
    expect(classifyWidgetError({ type: "StripeConnectionError" })).toBe("network");
    expect(classifyWidgetError(Object.assign(new Error("x"), { code: "ENOTFOUND" }))).toBe("network");
    expect(classifyWidgetError(new TypeError("fetch failed"))).toBe("network");
    expect(classifyWidgetError(new Error("boom"))).toBe("other");
    expect(classifyWidgetError("nope")).toBe("other");
  });

  it("keeps cached data only when the key is not the problem", () => {
    expect(canKeepCachedData("network")).toBe(true);
    expect(canKeepCachedData("other")).toBe(true);
    expect(canKeepCachedData("auth")).toBe(false);
    expect(canKeepCachedData("permission")).toBe(false);
  });
});

describe("messages", () => {
  it("names the account and environment, never the raw error", () => {
    expect(describeLoadError("auth", "Acme GmbH · Live")).toEqual({
      title: "Key Rejected for Acme GmbH · Live",
      subtitle: "Update it in Manage Stripe Accounts",
    });
    expect(describeLoadError("network", "Acme GmbH · Test").subtitle).toContain("Acme GmbH · Test");
  });

  it("redacts keys from log lines", () => {
    const key = ["sk", "live", "abcdefghijklmnop1234"].join("_");
    const line = describeErrorForLog(Object.assign(new Error(`Invalid API Key provided: ${key}`), { statusCode: 401 }));
    expect(line).not.toContain(key);
    expect(line).toContain("[redacted key]");
    expect(line).toContain("auth");
  });
});
