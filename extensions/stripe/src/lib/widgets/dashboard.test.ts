import { describe, expect, it } from "vitest";
import { dashboardUrl } from "@src/lib/widgets/dashboard";

describe("dashboardUrl", () => {
  it("adds /test in Test mode", () => {
    expect(dashboardUrl({ environment: "live" }, "payments")).toBe("https://dashboard.stripe.com/payments");
    expect(dashboardUrl({ environment: "test" }, "/disputes/dp_1")).toBe(
      "https://dashboard.stripe.com/test/disputes/dp_1",
    );
  });

  it("opens the profile's account in Live when it has an account id", () => {
    expect(dashboardUrl({ environment: "live", accountId: "acct_1Acme" }, "payments", { status: "failed" })).toBe(
      "https://dashboard.stripe.com/acct_1Acme/payments?status=failed",
    );
    expect(dashboardUrl({ environment: "live", accountId: "../evil" }, "payments")).toBe(
      "https://dashboard.stripe.com/payments",
    );
  });

  it("omits the account id in Test (the id is the Live account's; sandboxes have their own)", () => {
    expect(dashboardUrl({ environment: "test", accountId: "acct_1Acme" }, "payments", { status: "failed" })).toBe(
      "https://dashboard.stripe.com/test/payments?status=failed",
    );
  });
});
