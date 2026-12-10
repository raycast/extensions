import { describe, expect, it } from "vitest";
import { dashboardBaseUrl } from "@src/lib/dashboard-url";

describe("dashboardBaseUrl", () => {
  it("adds /test in Test mode, without the account id", () => {
    expect(dashboardBaseUrl({ environment: "test" })).toBe("https://dashboard.stripe.com/test");
    expect(dashboardBaseUrl({ environment: "test", accountId: "acct_1Acme" })).toBe(
      "https://dashboard.stripe.com/test",
    );
  });

  it("opens the profile's account in Live when its id is known", () => {
    expect(dashboardBaseUrl({ environment: "live" })).toBe("https://dashboard.stripe.com");
    expect(dashboardBaseUrl({ environment: "live", accountId: "acct_1Acme" })).toBe(
      "https://dashboard.stripe.com/acct_1Acme",
    );
    expect(`${dashboardBaseUrl({ environment: "live", accountId: "acct_1Acme" })}/payments/pi_1`).toBe(
      "https://dashboard.stripe.com/acct_1Acme/payments/pi_1",
    );
  });

  it("ignores account ids that are not shaped like one", () => {
    expect(dashboardBaseUrl({ environment: "live", accountId: "../evil" })).toBe("https://dashboard.stripe.com");
  });
});
