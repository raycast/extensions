import { describe, expect, it } from "vitest";
import { formatAccountLine, formatMutationMessage, formatMutationTitle, LIVE_WARNING } from "@src/lib/mutation-summary";

describe("formatAccountLine", () => {
  it("names the profile and environment", () => {
    expect(formatAccountLine("Acme", "live")).toBe("Account: Acme · Live mode");
    expect(formatAccountLine("Acme", "test")).toBe("Account: Acme · Test mode");
    expect(formatAccountLine(undefined, "test")).toBe("Account: Unnamed profile · Test mode");
  });
});

describe("formatMutationTitle", () => {
  it("prefixes the environment", () => {
    expect(formatMutationTitle("Refund Payment?", "live")).toBe("[Live] Refund Payment?");
    expect(formatMutationTitle("Refund Payment?", "test")).toBe("[Test] Refund Payment?");
  });
});

describe("formatMutationMessage", () => {
  it("lists details, then the account, then the live warning", () => {
    expect(
      formatMutationMessage({
        title: "Refund",
        details: ["Amount: $12.50", null, false, "", "Customer: a@b.co"],
        profileName: "Acme",
        environment: "live",
      }),
    ).toBe(["Amount: $12.50", "Customer: a@b.co", "Account: Acme · Live mode", LIVE_WARNING].join("\n"));
  });

  it("omits the live warning in test mode or when disabled", () => {
    expect(formatMutationMessage({ title: "x", profileName: "Acme", environment: "test" })).toBe(
      "Account: Acme · Test mode",
    );
    expect(formatMutationMessage({ title: "x", profileName: "Acme", environment: "live", liveWarning: null })).toBe(
      "Account: Acme · Live mode",
    );
  });
});
