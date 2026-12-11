import { describe, expect, it } from "vitest";
import { classifyStripeId, cleanSearchInput, isEmail, parseSearchInput } from "@src/lib/object-ids";

// Key-shaped strings are built at runtime so secret scanners never see one in source.
const fakeKey = (...parts: string[]) => parts.join("_");

describe("classifyStripeId", () => {
  it.each([
    ["ch_3RkLenaPro0001", "charge", "payments/ch_3RkLenaPro0001", "charges"],
    ["py_1AbcDef", "charge", "payments/py_1AbcDef", "charges"],
    ["pi_3RkUncaptured001", "payment_intent", "payments/pi_3RkUncaptured001", "paymentIntents"],
    ["cus_RkLenaMuller01", "customer", "customers/cus_RkLenaMuller01", "customers"],
    ["in_RkLena0003", "invoice", "invoices/in_RkLena0003", "invoices"],
    ["sub_RkLenaProChf", "subscription", "subscriptions/sub_RkLenaProChf", "subscriptions"],
    ["si_Abc123", "subscription_item", null, "subscriptionItems"],
    ["evt_1Abc", "event", "events/evt_1Abc", "events"],
    ["po_RkUsdInTransit01", "payout", "payouts/po_RkUsdInTransit01", "payouts"],
    ["re_3RkOliviaFull001", "refund", null, "refunds"],
    ["dp_RkAcmeFraud001", "dispute", "disputes/dp_RkAcmeFraud001", "disputes"],
    ["du_1Abc", "dispute", "disputes/du_1Abc", "disputes"],
    ["acct_1Abc", "account", "connect/accounts/acct_1Abc", "accounts"],
    ["price_RkProChfMonthly", "price", "prices/price_RkProChfMonthly", "prices"],
    ["prod_RkProPlan", "product", "products/prod_RkProPlan", "products"],
    ["pm_1Abc", "payment_method", null, "paymentMethods"],
    ["cs_test_a1B2c3", "checkout_session", null, "checkout.sessions"],
    ["plink_1Abc", "payment_link", "payment-links/plink_1Abc", "paymentLinks"],
    ["txn_RkStripeFee0001", "balance_transaction", null, "balanceTransactions"],
  ])("%s is a %s", (id, type, dashboardPath, resource) => {
    expect(classifyStripeId(id)).toMatchObject({ type, dashboardPath, resource });
  });

  it.each(["", "ch_", "ch_ab", "xyz_123456", "cus 123", "CUS_123456", "sub_sched_1Abc", "hello"])(
    "rejects %j",
    (value) => {
      expect(classifyStripeId(value)).toBeNull();
    },
  );
});

describe("cleanSearchInput", () => {
  it("trims whitespace, wrapping quotes, backticks and angle brackets", () => {
    expect(cleanSearchInput("  pi_123abc \n")).toBe("pi_123abc");
    expect(cleanSearchInput(`"pi_123abc"`)).toBe("pi_123abc");
    expect(cleanSearchInput("'`pi_123abc`'")).toBe("pi_123abc");
    expect(cleanSearchInput("<https://dashboard.stripe.com/payments/pi_1>")).toBe(
      "https://dashboard.stripe.com/payments/pi_1",
    );
  });

  it("keeps unbalanced quotes and drops mailto:", () => {
    expect(cleanSearchInput(`"pi_123abc`)).toBe(`"pi_123abc`);
    expect(cleanSearchInput("mailto:lena@alpenhaus.ch")).toBe("lena@alpenhaus.ch");
  });
});

describe("isEmail", () => {
  it("accepts addresses and rejects other text", () => {
    expect(isEmail("lena@alpenhaus.ch")).toBe(true);
    expect(isEmail("a.b+tag@sub.example.co")).toBe(true);
    expect(isEmail("lena@alpenhaus")).toBe(false);
    expect(isEmail("lena alpenhaus.ch")).toBe(false);
    expect(isEmail("@alpenhaus.ch")).toBe(false);
  });
});

describe("parseSearchInput", () => {
  it("returns empty for blank input", () => {
    expect(parseSearchInput("   ")).toEqual({ kind: "empty" });
  });

  it("recognizes ids, tolerating whitespace and quotes", () => {
    expect(parseSearchInput(` "cus_RkLenaMuller01" `)).toMatchObject({
      kind: "id",
      id: "cus_RkLenaMuller01",
      source: "id",
      object: { type: "customer" },
    });
    expect(parseSearchInput("pi_123abc")).not.toHaveProperty("environment");
  });

  it("takes the mode from ids that carry it", () => {
    expect(parseSearchInput("cs_live_a1B2c3")).toMatchObject({ kind: "id", environment: "live" });
    expect(parseSearchInput("cs_test_a1B2c3")).toMatchObject({ kind: "id", environment: "test" });
  });

  it("extracts the id and mode from Dashboard URLs", () => {
    expect(parseSearchInput("https://dashboard.stripe.com/test/payments/pi_3RkUncaptured001")).toEqual({
      kind: "id",
      id: "pi_3RkUncaptured001",
      source: "url",
      environment: "test",
      object: expect.objectContaining({ type: "payment_intent" }),
    });
    expect(parseSearchInput("https://dashboard.stripe.com/customers/cus_RkLenaMuller01?tab=payments")).toMatchObject({
      kind: "id",
      id: "cus_RkLenaMuller01",
      environment: "live",
    });
  });

  it("prefers the last id in a URL path", () => {
    expect(parseSearchInput("https://dashboard.stripe.com/acct_1Abc/test/invoices/in_RkLena0003")).toMatchObject({
      id: "in_RkLena0003",
      environment: "test",
    });
    expect(parseSearchInput("https://dashboard.stripe.com/connect/accounts/acct_1Abc")).toMatchObject({
      id: "acct_1Abc",
      environment: "live",
    });
  });

  it("returns the account a Dashboard URL is for", () => {
    expect(parseSearchInput("https://dashboard.stripe.com/acct_1Abc/test/invoices/in_RkLena0003")).toMatchObject({
      id: "in_RkLena0003",
      accountId: "acct_1Abc",
    });
    expect(parseSearchInput("https://dashboard.stripe.com/acct_1Abc/connect/accounts/acct_2Def")).toMatchObject({
      id: "acct_2Def",
      accountId: "acct_1Abc",
    });
    // A connected account that is the object itself is not the account the Dashboard shows.
    expect(parseSearchInput("https://dashboard.stripe.com/connect/accounts/acct_1Abc")).not.toHaveProperty("accountId");
    expect(parseSearchInput("https://dashboard.stripe.com/test/payments/pi_3RkUncaptured001")).not.toHaveProperty(
      "accountId",
    );
  });

  it("treats other URLs as text", () => {
    expect(parseSearchInput("https://example.com/payments/pi_123abc")).toEqual({
      kind: "text",
      text: "https://example.com/payments/pi_123abc",
    });
    expect(parseSearchInput("https://dashboard.stripe.com/test/payments")).toMatchObject({ kind: "text" });
  });

  it("treats Dashboard URLs with malformed escapes as text instead of throwing", () => {
    expect(parseSearchInput("https://dashboard.stripe.com/test/%")).toEqual({
      kind: "text",
      text: "https://dashboard.stripe.com/test/%",
    });
    expect(parseSearchInput("https://dashboard.stripe.com/test/payments/pi_1%E0%A4%A")).toMatchObject({
      kind: "text",
    });
  });

  it("recognizes emails", () => {
    expect(parseSearchInput("mailto:Lena@Alpenhaus.ch")).toEqual({ kind: "email", email: "Lena@Alpenhaus.ch" });
  });

  it("falls back to text", () => {
    expect(parseSearchInput("Lena Müller")).toEqual({ kind: "text", text: "Lena Müller" });
  });

  it("never passes API keys or webhook secrets on", () => {
    const apiKey = { kind: "secret", secret: "api_key" };
    expect(parseSearchInput(fakeKey("sk", "test", "FAKE0"))).toEqual(apiKey);
    expect(parseSearchInput(fakeKey("rk", "live", "FAKE0"))).toEqual(apiKey);
    expect(parseSearchInput(` "${fakeKey("pk", "live", "FAKE0")}" `)).toEqual(apiKey);
    expect(parseSearchInput(fakeKey("whsec", "FAKE0"))).toEqual(apiKey);
    expect(parseSearchInput(`key is ${fakeKey("sk", "live", "FAKE0")}`)).toEqual(apiKey);
  });

  it("never passes ephemeral keys on", () => {
    expect(parseSearchInput(fakeKey("ek", "test", "FAKE0"))).toEqual({ kind: "secret", secret: "api_key" });
    expect(parseSearchInput(fakeKey("ek", "live", "FAKE0"))).toEqual({ kind: "secret", secret: "api_key" });
  });

  it("never treats a client secret as an id, and offers only its intent's id", () => {
    const paymentIntentSecret = fakeKey("pi", "3RkFake0001", "secret", "FAKE0abc");
    const setupIntentSecret = fakeKey("seti", "1RkFake0002", "secret", "FAKE0def");
    expect(classifyStripeId(paymentIntentSecret)).toBeNull();
    expect(parseSearchInput(paymentIntentSecret)).toEqual({
      kind: "secret",
      secret: "client_secret",
      baseId: "pi_3RkFake0001",
    });
    expect(parseSearchInput(` "${setupIntentSecret}" `)).toEqual({
      kind: "secret",
      secret: "client_secret",
      baseId: "seti_1RkFake0002",
    });
    // Anything else carrying "_secret_" (e.g. a checkout URL with a client secret) is a secret without a base id.
    expect(parseSearchInput(`https://example.com/pay?cs=${paymentIntentSecret}`)).toEqual({
      kind: "secret",
      secret: "client_secret",
    });
    expect(parseSearchInput(`https://dashboard.stripe.com/payments/${paymentIntentSecret}`)).toMatchObject({
      kind: "secret",
    });
  });
});
