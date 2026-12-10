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
  it("redacts keys glued to other words", () => {
    expect(redactSecrets("api_key_sk_live_abc123")).toBe("api_key_[redacted key]");
    expect(redactSecrets("key=rk_test_abc,")).toBe("key=[redacted key],");
  });
  it("redacts webhook signing secrets", () => {
    expect(redactSecrets("secret: whsec_AbC123")).toBe("secret: [redacted key]");
    expect(redactSecrets("x_whsec_AbC123")).toBe("x_[redacted key]");
  });
  it("leaves object ids alone", () => {
    expect(redactSecrets("ch_123 pi_456 cus_789 sub_1 evt_2 acct_3")).toBe("ch_123 pi_456 cus_789 sub_1 evt_2 acct_3");
    expect(redactSecrets("ask_test_1")).toBe("ask_test_1");
  });
  it("leaves other text alone", () => expect(redactSecrets("No such charge: ch_123")).toBe("No such charge: ch_123"));
});
