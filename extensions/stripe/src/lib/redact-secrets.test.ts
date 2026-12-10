import { describe, expect, it } from "vitest";
import { redactSecrets } from "@src/lib/redact-secrets";

describe("redactSecrets", () => {
  it("redacts secret, restricted and publishable keys", () => {
    expect(redactSecrets("Invalid API Key provided: sk_test_abc123")).toBe("Invalid API Key provided: [redacted key]");
    expect(redactSecrets("rk_live_X1 and pk_test_Y2")).toBe("[redacted key] and [redacted key]");
  });
  it("redacts Stripe's masked keys", () => {
    expect(redactSecrets("Invalid API Key provided: sk_live_********1234")).toBe(
      "Invalid API Key provided: [redacted key]",
    );
  });
  it("leaves other text alone", () => expect(redactSecrets("No such charge: ch_123")).toBe("No such charge: ch_123"));
});
