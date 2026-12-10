import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { WIDGET_INTERVALS } from "@src/lib/widgets/constants";
import { NOW, NOW_S, HOUR } from "@src/lib/widgets/fixtures";
import {
  RECENT_PAYMENTS_MAX_ITEMS,
  RECENT_PAYMENTS_READ_LIMIT,
  withoutRetriedFailures,
  shortenCustomer,
  describeCustomer,
  formatRelativeTime,
  isRecentPayments,
  loadRecentPayments,
  recentPaymentItems,
  toRecentPayment,
  type RecentChargeSource,
  type RecentPaymentsClient,
} from "@src/lib/widgets/recent-payments";

let seq = 0;
const charge = (overrides: Partial<RecentChargeSource> = {}): RecentChargeSource => {
  const amount = overrides.amount ?? 1000;
  const succeeded = (overrides.status ?? "succeeded") === "succeeded";
  return {
    id: `ch_${++seq}`,
    amount,
    amount_captured: succeeded ? amount : 0,
    captured: succeeded,
    amount_refunded: 0,
    currency: "usd",
    status: "succeeded",
    refunded: false,
    disputed: false,
    description: null,
    created: NOW_S - HOUR,
    billing_details: { address: null, email: null, name: null, phone: null, tax_id: null },
    payment_intent: null,
    customer: null,
    receipt_url: null,
    receipt_email: null,
    payment_method_details: { card: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, country: "US" } },
    ...overrides,
  };
};

const fakeClient = (pages: (params: Stripe.ChargeListParams) => RecentChargeSource[] | Error) => {
  const calls: Stripe.ChargeListParams[] = [];
  const client: RecentPaymentsClient = {
    charges: {
      list: async (params) => {
        calls.push(params);
        const result = pages(params);
        if (result instanceof Error) throw result;
        return { data: result, has_more: false };
      },
    },
  };
  return { client, calls };
};

const permissionError = () => Object.assign(new Error("denied"), { type: "StripePermissionError", statusCode: 403 });

const target = { environment: "live" as const, label: "Acme GmbH · Live" };

describe("toRecentPayment status", () => {
  const status = (overrides: Partial<RecentChargeSource>) => toRecentPayment(charge(overrides));

  it("maps succeeded, failed and pending", () => {
    expect(status({}).status).toBe("succeeded");
    expect(status({}).statusLabel).toBe("Succeeded");
    expect(status({ status: "failed" }).status).toBe("failed");
    expect(status({ status: "failed" }).statusLabel).toBe("Failed");
    expect(status({ status: "pending" }).status).toBe("pending");
  });

  it("marks full and partial refunds like the Charges command", () => {
    const full = status({ refunded: true, amount_refunded: 1000 });
    expect(full.status).toBe("refunded");
    expect(full.statusLabel).toBe("Succeeded · Fully Refunded");
    const partial = status({ amount_refunded: 400 });
    expect(partial.status).toBe("partially-refunded");
    expect(partial.statusLabel).toBe("Succeeded · Partially Refunded");
  });

  it("marks uncaptured authorizations, and a released one as refunded", () => {
    const uncaptured = status({ captured: false, amount_captured: 0 });
    expect(uncaptured.status).toBe("uncaptured");
    expect(uncaptured.statusLabel).toBe("Succeeded · Uncaptured");
    expect(status({ captured: false, amount_captured: 0, refunded: true, amount_refunded: 1000 }).status).toBe(
      "refunded",
    );
  });

  it("puts disputes before the charge status", () => {
    const disputed = status({ disputed: true });
    expect(disputed.status).toBe("disputed");
    expect(disputed.statusLabel).toBe("Disputed · Succeeded");
  });

  it("links the payment intent, else the charge", () => {
    expect(status({ id: "ch_x", payment_intent: "pi_x" }).dashboardPath).toBe("payments/pi_x");
    expect(status({ id: "ch_y" }).dashboardPath).toBe("payments/ch_y");
  });

  it("keeps only brand and last four of the card", () => {
    const payment = toRecentPayment(charge());
    expect(payment.card).toBe("Visa •••• 4242");
    expect(JSON.stringify(payment)).not.toMatch(/2030|exp/);
    expect(toRecentPayment(charge({ payment_method_details: null })).card).toBeUndefined();
  });
});

describe("shortenCustomer", () => {
  it("shows a first name and last initial, an email's name part, or a cut description", () => {
    expect(shortenCustomer("Lena Müller")).toBe("Lena M.");
    expect(shortenCustomer("Anna Maria von Steiger")).toBe("Anna S.");
    expect(shortenCustomer("Yuki")).toBe("Yuki");
    expect(shortenCustomer("Lena Ölz")).toBe("Lena Ö.");
    expect(shortenCustomer("Bäckerei Schulz")).toBe("Bäckerei S.");
    expect(shortenCustomer("Max 2")).toBe("Max 2");
    expect(shortenCustomer("Bartholomew-Alexander Smith")).toBe("Bartholomew-Ale…");
    expect(shortenCustomer("lena.mueller@example.com", "email")).toBe("lena.mueller");
    expect(shortenCustomer("Pro Plan, annual", "description")).toBe("Pro Plan, annual");
    expect(shortenCustomer("Pro Plan, annual billing", "description")).toBe("Pro Plan, annua…");
  });
});

describe("describeCustomer", () => {
  const billing = (name: string | null, email: string | null) => ({
    address: null,
    email,
    name,
    phone: null,
    tax_id: null,
  });
  const customer = (fields: Partial<Stripe.Customer>) =>
    ({ id: "cus_1", object: "customer", ...fields }) as Stripe.Customer;

  it("prefers the expanded customer's name, then its email", () => {
    expect(describeCustomer(charge({ customer: customer({ name: "Lena", email: "l@x.ch" }) }))).toBe("Lena");
    expect(describeCustomer(charge({ customer: customer({ name: null, email: "l@x.ch" }) }))).toBe("l@x.ch");
  });

  it("falls back to billing name, billing email, receipt email, then description", () => {
    const deleted = { id: "cus_2", object: "customer", deleted: true } as Stripe.DeletedCustomer;
    expect(describeCustomer(charge({ customer: deleted, billing_details: billing("Bill", "b@x.ch") }))).toBe("Bill");
    expect(describeCustomer(charge({ customer: "cus_3", billing_details: billing(" ", "b@x.ch") }))).toBe("b@x.ch");
    expect(describeCustomer(charge({ receipt_email: "r@x.ch", description: "Pro" }))).toBe("r@x.ch");
    expect(describeCustomer(charge({ description: "Pro Plan" }))).toBe("Pro Plan");
    expect(describeCustomer(charge())).toBeUndefined();
  });

  it("shortens a long description", () => {
    const text = describeCustomer(charge({ description: "A".repeat(80) }));
    expect(text).toHaveLength(40);
    expect(text?.endsWith("…")).toBe(true);
  });
});

describe("loadRecentPayments", () => {
  it("makes one request for the latest items with the customer expanded, newest first", async () => {
    const older = charge({ created: NOW_S - 3 * HOUR });
    const newest = charge({ created: NOW_S - 60 });
    const middle = charge({ created: NOW_S - 2 * HOUR });
    const { client, calls } = fakeClient(() => [older, newest, middle]);
    const result = await loadRecentPayments(client);
    expect(calls).toEqual([{ limit: RECENT_PAYMENTS_READ_LIMIT, expand: ["data.customer"] }]);
    expect(result.payments.map((p) => p.id)).toEqual([newest.id, middle.id, older.id]);
  });

  it("leaves out a failed attempt whose payment intent was then paid", async () => {
    const failed = charge({ status: "failed", payment_intent: "pi_1", created: NOW_S - 120 });
    const retried = charge({ payment_intent: "pi_1", created: NOW_S - 60 });
    const lone = charge({ status: "failed", payment_intent: "pi_2", created: NOW_S - 30 });
    const noIntent = charge({ status: "failed", created: NOW_S - 10 });
    const { client } = fakeClient(() => [noIntent, lone, retried, failed]);
    const result = await loadRecentPayments(client);
    expect(result.payments.map((p) => p.id)).toEqual([noIntent.id, lone.id, retried.id]);
  });

  it("keeps failures that were never retried", () => {
    const a = charge({ status: "failed", payment_intent: "pi_a" });
    const b = charge({ status: "failed", payment_intent: "pi_a" });
    expect(withoutRetriedFailures([a, b])).toEqual([a, b]);
  });

  it("never returns more than the card can show", async () => {
    const { client } = fakeClient(() => Array.from({ length: 20 }, (_, i) => charge({ created: NOW_S - i })));
    expect((await loadRecentPayments(client)).payments).toHaveLength(RECENT_PAYMENTS_MAX_ITEMS);
  });

  it("retries without the expansion when the key may not read customers", async () => {
    const c = charge({ billing_details: { address: null, email: "b@x.ch", name: null, phone: null, tax_id: null } });
    const { client, calls } = fakeClient((params) => (params.expand ? permissionError() : [c]));
    const result = await loadRecentPayments(client);
    expect(calls).toEqual([
      { limit: RECENT_PAYMENTS_READ_LIMIT, expand: ["data.customer"] },
      { limit: RECENT_PAYMENTS_READ_LIMIT },
    ]);
    expect(result.payments[0].customer).toBe("b@x.ch");
  });

  it("throws other errors without retrying", async () => {
    const { client, calls } = fakeClient(() => Object.assign(new Error("down"), { type: "StripeConnectionError" }));
    await expect(loadRecentPayments(client)).rejects.toThrow("down");
    expect(calls).toHaveLength(1);
  });

  it("returns an empty list when there are no charges", async () => {
    const { client } = fakeClient(() => []);
    expect(await loadRecentPayments(client)).toEqual({ payments: [] });
  });
});

describe("isRecentPayments", () => {
  it("accepts what the loader returns and rejects other shapes", async () => {
    const { client } = fakeClient(() => [charge(), charge({ status: "failed" })]);
    const data = await loadRecentPayments(client);
    expect(isRecentPayments(JSON.parse(JSON.stringify(data)))).toBe(true);
    expect(isRecentPayments({ payments: [{ id: "x" }] })).toBe(false);
    expect(isRecentPayments({ payments: [{ ...data.payments[0], status: "weird" }] })).toBe(false);
    expect(isRecentPayments({ currencies: [] })).toBe(false);
  });
});

describe("formatRelativeTime", () => {
  const now = NOW.getTime(); // Thu 10 Dec 2026, 09:30 UTC
  const rel = (secondsAgo: number) => formatRelativeTime(NOW_S - secondsAgo, now, "en-US", "UTC");

  it("uses minutes, hours, weekdays, then dates", () => {
    expect(rel(10)).toBe("now");
    expect(rel(-120)).toBe("now");
    expect(rel(5 * 60)).toBe("5m");
    expect(rel(2 * HOUR)).toBe("2h");
    expect(rel(23 * HOUR)).toBe("23h");
    expect(rel(3 * 24 * HOUR)).toBe("Mon");
    expect(rel(6 * 24 * HOUR)).toBe("Fri");
    expect(rel(7 * 24 * HOUR)).toBe("Dec 3");
  });

  it("counts calendar days in the given time zone", () => {
    // 6 days and 23 hours ago is still last Thursday: shown as a date, never as today's weekday.
    expect(rel(7 * 24 * HOUR - HOUR)).toBe("Dec 3");
  });
});

describe("recentPaymentItems", () => {
  const now = NOW.getTime();
  const build = async (charges: RecentChargeSource[], updatedAt = now, refreshFailed = false) => {
    const { client } = fakeClient(() => charges);
    return recentPaymentItems(await loadRecentPayments(client), {
      target,
      now,
      updatedAt,
      refreshFailed,
      locale: "en-US",
      timeZone: "UTC",
    });
  };

  it("leads with the exact amount and shows only the time, without the account", async () => {
    const items = await build([
      charge({
        amount: 125000,
        currency: "chf",
        created: NOW_S - 300,
        billing_details: { address: null, email: null, name: "Lena", phone: null, tax_id: null },
      }),
      charge({ amount: 980, currency: "jpy", created: NOW_S - 2 * HOUR }),
    ]);
    expect(items[0].title).toBe(formatAmount(125000, "chf", { trimZeroFraction: true }));
    expect(items[0].title.replace(/\s/g, " ")).toBe("CHF 1,250");
    expect(items[0].subtitle).toBe("Lena");
    expect(items[0].iconTooltip).toBe("Succeeded · Lena · Visa •••• 4242");
    expect(items[0].time.text).toBe("5m");
    expect(items[0].time.tooltip).toContain("2026");
    expect(items[0].time.tooltip).not.toContain("Acme");
    expect(items[0].time.stale).toBeUndefined();
    expect(items[1].title).toBe("¥980");
    expect(items[1].time.text).toBe("2h");
  });

  it("marks every row's time stale when the data is old or the refresh failed", async () => {
    const old = await build([charge(), charge(), charge()], now - 3 * WIDGET_INTERVALS["recent-payments"]);
    expect(old).toHaveLength(3);
    for (const item of old) {
      expect(item.time.stale).toBe(true);
      expect(item.time.tooltip).toMatch(/2026, .* · Acme GmbH · Live · Updated /);
    }
    const failed = await build([charge(), charge()], now, true);
    expect(failed.every((item) => item.time.stale)).toBe(true);
    const fresh = await build([charge(), charge()]);
    expect(fresh.every((item) => item.time.stale === undefined)).toBe(true);
    expect(fresh.every((item) => !item.time.tooltip.includes("Updated"))).toBe(true);
  });

  it("never shows a key or more than the last four card digits", async () => {
    const fakeKey = ["sk", "live", "FAKE0123456789"].join("_");
    const items = await build([
      charge({ description: `Paid with ${fakeKey}` }),
      charge({ status: "failed", receipt_email: `${fakeKey}@x.ch` }),
    ]);
    expect(items[0].subtitle).toBe("Paid with [reda…");
    expect(items[0].iconTooltip).toContain("Paid with [redacted key]");
    const { client } = fakeClient(() => [charge()]);
    const cached = JSON.stringify(await loadRecentPayments(client));
    for (const text of [JSON.stringify(items), cached]) {
      expect(text).not.toMatch(/(sk|rk|pk)_(test|live)_/);
      expect(text).not.toMatch(/\d{12,}/);
    }
  });
});
