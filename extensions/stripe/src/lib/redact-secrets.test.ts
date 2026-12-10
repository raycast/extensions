import { describe, expect, it } from "vitest";
import { redactSecrets } from "@src/lib/redact-secrets";

/**
 * Fake keys are built at runtime so no key-shaped literal sits in the source: secret scanners
 * (GitGuardian, GitHub push protection) flag those even when they are obviously fake.
 */
const fakeKey = (type: "sk" | "rk" | "pk", mode: "test" | "live", body = "FAKE0") => [type, mode, body].join("_");
const fakeWebhookSecret = (body = "FAKE0") => ["wh", "sec_", body].join("");
const R = "[redacted key]";

describe("redactSecrets", () => {
  it("redacts secret, restricted and publishable keys", () => {
    expect(redactSecrets(`Invalid API Key provided: ${fakeKey("sk", "test")}`)).toBe(`Invalid API Key provided: ${R}`);
    expect(redactSecrets(`${fakeKey("rk", "live")} and ${fakeKey("pk", "test")}`)).toBe(`${R} and ${R}`);
  });
  it("redacts Stripe's masked keys", () => {
    expect(redactSecrets(`Invalid API Key provided: ${fakeKey("sk", "live", "****0000")}`)).toBe(
      `Invalid API Key provided: ${R}`,
    );
  });
  it("redacts keys glued to other words", () => {
    expect(redactSecrets(`api_key_${fakeKey("sk", "live")}`)).toBe(`api_key_${R}`);
    expect(redactSecrets(`key=${fakeKey("rk", "test")},`)).toBe(`key=${R},`);
  });
  it("redacts webhook signing secrets", () => {
    expect(redactSecrets(`signing: ${fakeWebhookSecret()}`)).toBe(`signing: ${R}`);
    expect(redactSecrets(`x_${fakeWebhookSecret()}`)).toBe(`x_${R}`);
  });
  it("leaves object ids alone", () => {
    expect(redactSecrets("ch_123 pi_456 cus_789 sub_1 evt_2 acct_3")).toBe("ch_123 pi_456 cus_789 sub_1 evt_2 acct_3");
    expect(redactSecrets("ask_test_1")).toBe("ask_test_1");
  });
  it("leaves other text alone", () => expect(redactSecrets("No such charge: ch_123")).toBe("No such charge: ch_123"));
});
