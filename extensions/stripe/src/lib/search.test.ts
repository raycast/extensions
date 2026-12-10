import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { getEventCategory, type EventCategory } from "@src/lib/mappers/events";
import { classifyStripeId } from "@src/lib/object-ids";
import {
  buildCustomerScopedQuery,
  CHARGE_STATUS_FILTERS,
  chargeSearchFields,
  combineQuery,
  customerEmailQuery,
  customerTextQuery,
  escapeSearchValue,
  EVENT_CATEGORY_TYPES,
  eventMatchesCategory,
  findStatusFilter,
  isRawSearchQuery,
  matchesText,
  mergeEventStreams,
  metadataClause,
  numericClause,
  parseAmountQuery,
  PAYMENT_INTENT_STATUS_FILTERS,
  paymentIntentSearchFields,
  isSearchFallbackError,
  planSearch,
  SEARCH_QUERY_FIELDS,
  searchClause,
  summarizeObject,
} from "@src/lib/search";

const fakeKey = (...parts: string[]) => parts.join("_");

describe("query language", () => {
  it("escapes backslashes and double quotes", () => {
    expect(escapeSearchValue(`a"b\\c`)).toBe(`a\\"b\\\\c`);
    expect(escapeSearchValue("O'Brien")).toBe("O'Brien");
  });

  it("builds clauses", () => {
    expect(searchClause("status", "succeeded")).toBe(`status:"succeeded"`);
    expect(searchClause("name", `Jane "JJ" Doe`, "~")).toBe(`name~"Jane \\"JJ\\" Doe"`);
    expect(numericClause("amount", 1250)).toBe("amount:1250");
    expect(metadataClause(`order"id`, "6735")).toBe(`metadata["order\\"id"]:"6735"`);
  });

  it("combines groups with AND, alternatives with OR, never both", () => {
    expect(combineQuery([])).toEqual({ query: null, complete: true });
    expect(combineQuery([[], []])).toEqual({ query: null, complete: true });
    expect(combineQuery([["a:1"], ["b:2"]])).toEqual({ query: "a:1 AND b:2", complete: true });
    expect(combineQuery([["a:1", "a:2"]])).toEqual({ query: "a:1 OR a:2", complete: true });
    expect(combineQuery([["c:1"], ["a:1", "a:2"]])).toEqual({ query: "c:1", complete: false });
    expect(combineQuery([["a:1", "a:2"], ["c:1"]])).toEqual({ query: "a:1 OR a:2", complete: false });
  });

  it("detects raw query syntax on the resource's searchable fields", () => {
    const fields = SEARCH_QUERY_FIELDS.charge ?? [];
    expect(isRawSearchQuery(`status:"failed"`, fields)).toBe(true);
    expect(isRawSearchQuery(`metadata["order"]:"6735"`, fields)).toBe(true);
    expect(isRawSearchQuery("amount>1000", fields)).toBe(true);
    expect(isRawSearchQuery("-status:'failed'", fields)).toBe(true);
    expect(isRawSearchQuery(`status:"failed" AND amount>1000`, fields)).toBe(true);
    expect(isRawSearchQuery(`payment_method_details.card.last4:"4242"`, fields)).toBe(true);
    expect(isRawSearchQuery("lena", fields)).toBe(false);
    expect(isRawSearchQuery("https://example.com", fields)).toBe(false);
  });

  it("keeps prose with a colon as text", () => {
    const fields = SEARCH_QUERY_FIELDS.charge ?? [];
    expect(isRawSearchQuery("Order: 123", fields)).toBe(false);
    expect(isRawSearchQuery("re: refund", fields)).toBe(false);
    expect(isRawSearchQuery("status: failed", fields)).toBe(false);
    expect(isRawSearchQuery(`order:"123"`, fields)).toBe(false);
    expect(isRawSearchQuery(`status:"failed" AND order:"1"`, fields)).toBe(false);
    expect(isRawSearchQuery(`status["x"]:"failed"`, fields)).toBe(false);
    // Fields of another resource are not raw queries here.
    expect(isRawSearchQuery(`refunded:"true"`, SEARCH_QUERY_FIELDS.payment_intent ?? [])).toBe(false);
  });

  it("builds customer queries", () => {
    expect(customerEmailQuery("lena@alpenhaus.ch")).toBe(`email:"lena@alpenhaus.ch"`);
    expect(customerTextQuery("le")).toBeNull();
    expect(customerTextQuery(` "Lena" `)).toBe(`name~"Lena" OR email~"Lena"`);
  });
});

describe("parseAmountQuery", () => {
  it("needs a currency code", () => {
    expect(parseAmountQuery("12.50")).toBeNull();
    expect(parseAmountQuery("1,200")).toBeNull();
  });

  it("converts to minor units with the currency's exponent", () => {
    expect(parseAmountQuery("12.50 usd")).toEqual({ amount: 1250, currency: "usd" });
    expect(parseAmountQuery("EUR 1,200")).toEqual({ amount: 120000, currency: "eur" });
    expect(parseAmountQuery("1000 JPY")).toEqual({ amount: 1000, currency: "jpy" });
    expect(parseAmountQuery("1.234 kwd")).toEqual({ amount: 1234, currency: "kwd" });
  });

  it("rejects invalid amounts and unknown codes", () => {
    expect(parseAmountQuery("10.5 jpy")).toBeNull();
    expect(parseAmountQuery("12,50 eur")).toBeNull();
    expect(parseAmountQuery("12 abc")).toBeNull();
    expect(parseAmountQuery("the 12")).toBeNull();
  });
});

describe("planSearch", () => {
  const charges = { objectTypes: ["charge" as const], statusClauses: [], supportsLast4: true };
  const failed = { ...charges, statusClauses: [`status:"failed"`] };
  const pis = { objectTypes: ["payment_intent" as const], statusClauses: [], supportsLast4: false };
  const incomplete = {
    ...pis,
    statusClauses: [`status:"requires_payment_method"`, `status:"requires_action"`],
  };

  it("lists when there is nothing to search", () => {
    expect(planSearch("", charges)).toEqual({ kind: "list", localText: "" });
  });

  it("searches by status alone", () => {
    expect(planSearch("  ", failed)).toEqual({ kind: "search", query: `status:"failed"`, localText: "", text: "" });
    expect(planSearch("", incomplete)).toMatchObject({
      query: `status:"requires_payment_method" OR status:"requires_action"`,
    });
  });

  it("retrieves ids of the listed type, also from Dashboard URLs", () => {
    expect(planSearch("ch_3RkLenaPro0001", charges)).toEqual({
      kind: "retrieve",
      id: "ch_3RkLenaPro0001",
      text: "ch_3RkLenaPro0001",
    });
    expect(planSearch("https://dashboard.stripe.com/test/payments/pi_3RkUncaptured001", pis)).toMatchObject({
      kind: "retrieve",
      id: "pi_3RkUncaptured001",
    });
  });

  it("searches by customer id", () => {
    expect(planSearch("cus_RkLenaMuller01", failed)).toMatchObject({
      kind: "search",
      query: `customer:"cus_RkLenaMuller01" AND status:"failed"`,
    });
  });

  it("drops a multi-status filter it cannot AND (the view filters those client-side)", () => {
    expect(planSearch("cus_RkLenaMuller01", incomplete)).toMatchObject({ query: `customer:"cus_RkLenaMuller01"` });
  });

  it("filters other ids client-side", () => {
    expect(planSearch("pi_3RkLenaPro0001", charges)).toEqual({ kind: "list", localText: "pi_3RkLenaPro0001" });
    expect(planSearch("pi_3RkLenaPro0001", failed)).toEqual({
      kind: "search",
      query: `status:"failed"`,
      localText: "pi_3RkLenaPro0001",
      text: "pi_3RkLenaPro0001",
    });
  });

  it("resolves emails through customers", () => {
    expect(planSearch("mailto:lena@alpenhaus.ch", failed)).toEqual({
      kind: "customer_email",
      email: "lena@alpenhaus.ch",
      groups: [[`status:"failed"`]],
      text: "lena@alpenhaus.ch",
    });
  });

  it("searches card last 4 or postal code on charges only, listing if Search finds nothing", () => {
    expect(planSearch("4242", charges)).toEqual({
      kind: "search",
      query: `payment_method_details.card.last4:"4242" OR billing_details.address.postal_code:"4242"`,
      localText: "",
      text: "4242",
      listIfEmpty: true,
    });
    // Stripe cannot mix AND and OR: with a status filter, the card's last 4 only.
    expect(planSearch("4242", failed)).toMatchObject({
      query: `payment_method_details.card.last4:"4242" AND status:"failed"`,
      listIfEmpty: true,
    });
    expect(planSearch("4242", pis)).toEqual({ kind: "list", localText: "4242" });
  });

  it("searches amounts with a currency", () => {
    expect(planSearch("12.50 usd", failed)).toMatchObject({
      query: `amount:1250 AND currency:"usd" AND status:"failed"`,
    });
    expect(planSearch("12.50", charges)).toEqual({ kind: "list", localText: "12.50" });
  });

  it("passes raw queries through, marked raw", () => {
    expect(planSearch(`metadata["order"]:"6735"`, failed)).toMatchObject({
      query: `metadata["order"]:"6735" AND status:"failed"`,
      raw: true,
      localText: "",
    });
    expect(planSearch(`status:"failed" OR status:"pending"`, failed)).toMatchObject({
      query: `status:"failed" OR status:"pending"`,
      raw: true,
    });
  });

  it("treats prose with a colon as text, never as a query", () => {
    expect(planSearch("Order: 123", charges)).toEqual({ kind: "list", localText: "Order: 123" });
    expect(planSearch("re: refund", charges)).toEqual({ kind: "list", localText: "re: refund" });
    expect(planSearch(`refunded:"true"`, pis)).toEqual({ kind: "list", localText: `refunded:"true"` });
  });

  it("filters plain text client-side", () => {
    expect(planSearch("Lena", charges)).toEqual({ kind: "list", localText: "Lena" });
  });

  it("does nothing with API keys", () => {
    expect(planSearch(fakeKey("sk", "live", "FAKE0"), charges)).toEqual({ kind: "secret" });
    expect(planSearch(fakeKey("ek", "test", "FAKE0"), charges)).toEqual({ kind: "secret" });
    expect(planSearch(fakeKey("pi", "3RkFake0001", "secret", "FAKE0abc"), pis)).toEqual({ kind: "secret" });
  });
});

describe("isSearchFallbackError", () => {
  it("falls back for errors about the search itself", () => {
    expect(
      isSearchFallbackError({ statusCode: 400, type: "StripeInvalidRequestError", message: "Invalid query" }),
    ).toBe(true);
    expect(isSearchFallbackError({ statusCode: 404, message: "Search is not available for this account" })).toBe(true);
  });

  it("shows every other error as it is", () => {
    expect(isSearchFallbackError({ statusCode: 401, message: "Invalid API Key provided" })).toBe(false);
    expect(isSearchFallbackError({ statusCode: 403, message: "The provided key does not have access" })).toBe(false);
    expect(isSearchFallbackError({ statusCode: 429, message: "Too many requests" })).toBe(false);
    expect(isSearchFallbackError({ statusCode: 500, message: "Search failed" })).toBe(false);
    expect(isSearchFallbackError({ statusCode: 404, code: "resource_missing", message: "No such search" })).toBe(false);
    expect(isSearchFallbackError(new Error("fetch failed"))).toBe(false);
    expect(isSearchFallbackError(null)).toBe(false);
  });
});

describe("buildCustomerScopedQuery", () => {
  it("returns null without customers", () => {
    expect(buildCustomerScopedQuery([], [[`status:"failed"`]])).toBeNull();
  });

  it("ANDs a single customer with the filter", () => {
    expect(buildCustomerScopedQuery(["cus_A1"], [[`status:"failed"`]])).toBe(`customer:"cus_A1" AND status:"failed"`);
  });

  it("ORs several customers and leaves the filter to the client", () => {
    expect(buildCustomerScopedQuery(["cus_A1", "cus_B2"], [[`status:"failed"`]])).toBe(
      `customer:"cus_A1" OR customer:"cus_B2"`,
    );
  });
});

describe("matchesText", () => {
  it("needs every token somewhere, case-insensitively", () => {
    expect(matchesText(["Lena Müller", "lena@alpenhaus.ch"], "lena ALPEN")).toBe(true);
    expect(matchesText(["Lena Müller"], "lena jonas")).toBe(false);
    expect(matchesText([null, undefined, ""], "")).toBe(true);
    expect(matchesText([null, 12], "12")).toBe(true);
  });
});

describe("status filters", () => {
  it("match charges", () => {
    const charge = { status: "succeeded", refunded: false, disputed: true } as Stripe.Charge;
    const matching = CHARGE_STATUS_FILTERS.filter((filter) => filter.matches(charge)).map((f) => f.value);
    expect(matching).toEqual(["all", "succeeded", "disputed"]);
  });

  it("match payment intents and build OR clauses for groups", () => {
    const incomplete = findStatusFilter(PAYMENT_INTENT_STATUS_FILTERS, "incomplete");
    expect(incomplete.matches({ status: "requires_action" })).toBe(true);
    expect(incomplete.matches({ status: "succeeded" })).toBe(false);
    expect(incomplete.clauses).toHaveLength(3);
    expect(findStatusFilter(PAYMENT_INTENT_STATUS_FILTERS, "nope").value).toBe("all");
  });
});

describe("search fields", () => {
  it("cover what the charges search bar promises", () => {
    const charge = {
      id: "ch_1",
      amount: 125000,
      currency: "usd",
      status: "succeeded",
      description: null,
      customer: { id: "cus_1" },
      payment_intent: "pi_1",
      billing_details: { email: "a@b.co", name: "Ann", address: { postal_code: "8001" } },
      payment_method_details: { card: { last4: "4242", brand: "visa" } },
      metadata: { order: "6735" },
    } as unknown as Stripe.Charge;
    const fields = chargeSearchFields(charge);
    for (const text of ["ch_1", "pi_1", "cus_1", "a@b.co", "ann", "8001", "4242", "1250.00", "$1,250.00", "6735"]) {
      expect(matchesText(fields, text)).toBe(true);
    }
  });

  it("cover payment intents", () => {
    const pi = {
      id: "pi_1",
      amount: 1000,
      currency: "jpy",
      status: "requires_action",
      description: "Order",
      customer: "cus_1",
      receipt_email: "a@b.co",
      latest_charge: "ch_1",
      metadata: {},
    } as unknown as Stripe.PaymentIntent;
    expect(matchesText(paymentIntentSearchFields(pi), "1000 jpy cus_1 ch_1 order a@b.co")).toBe(true);
  });
});

describe("events", () => {
  it("keeps category wildcards in sync with the Events mapper", () => {
    for (const [category, types] of Object.entries(EVENT_CATEGORY_TYPES) as [EventCategory, string[]][]) {
      for (const type of types) {
        expect(getEventCategory(type.replace(/\*$/, "anything"))).toBe(category);
      }
    }
  });

  it("matches categories", () => {
    expect(eventMatchesCategory("charge.dispute.created", "dispute")).toBe(true);
    expect(eventMatchesCategory("charge.dispute.created", "payment")).toBe(false);
    expect(eventMatchesCategory("charge.dispute.created", "all")).toBe(true);
  });

  const ev = (id: string, created: number) => ({ id, created });

  it("merges a single stream as is", () => {
    const result = mergeEventStreams([{ type: "a.*", data: [ev("1", 30), ev("2", 20)], hasMore: true }]);
    expect(result.data.map((e) => e.id)).toEqual(["1", "2"]);
    expect(result.cursor).toEqual({ "a.*": { after: "2", done: false } });
    expect(result.hasMore).toBe(true);
  });

  it("only emits events every unfinished stream has reached", () => {
    const result = mergeEventStreams([
      { type: "a.*", data: [ev("a1", 50), ev("a2", 40)], hasMore: true },
      { type: "b.*", data: [ev("b1", 45), ev("b2", 30), ev("b3", 10)], hasMore: true },
    ]);
    // a.* has only reached t=40, so b2 and b3 may be preceded by unseen a.* events: hold them back.
    expect(result.data.map((e) => e.id)).toEqual(["a1", "b1", "a2"]);
    expect(result.cursor).toEqual({ "a.*": { after: "a2", done: false }, "b.*": { after: "b1", done: false } });
  });

  it("finishes exhausted streams and keeps their cursor", () => {
    const first = mergeEventStreams([
      { type: "a.*", data: [ev("a1", 50)], hasMore: false },
      { type: "b.*", data: [ev("b1", 45), ev("b2", 30)], hasMore: true },
    ]);
    expect(first.data.map((e) => e.id)).toEqual(["a1", "b1", "b2"]);
    expect(first.cursor["a.*"]).toEqual({ after: "a1", done: true });

    const second = mergeEventStreams([{ type: "b.*", data: [ev("b3", 20)], hasMore: false }], first.cursor);
    expect(second.data.map((e) => e.id)).toEqual(["b3"]);
    expect(second.hasMore).toBe(false);
    expect(second.cursor["a.*"]).toEqual({ after: "a1", done: true });
  });

  it("keeps the previous cursor of a stream that emitted nothing", () => {
    const result = mergeEventStreams(
      [
        { type: "a.*", data: [ev("a9", 5)], hasMore: true },
        { type: "b.*", data: [ev("b9", 60)], hasMore: true },
      ],
      { "a.*": { after: "a8", done: false }, "b.*": { after: "b8", done: false } },
    );
    expect(result.data.map((e) => e.id)).toEqual(["b9"]);
    expect(result.cursor["a.*"]).toEqual({ after: "a8", done: false });
    expect(result.cursor["b.*"]).toEqual({ after: "b9", done: false });
  });

  it("dedupes and ends streams that return nothing", () => {
    const result = mergeEventStreams([
      { type: "a.*", data: [ev("x", 10)], hasMore: false },
      { type: "b.*", data: [ev("x", 10)], hasMore: false },
      { type: "c.*", data: [], hasMore: true },
    ]);
    expect(result.data.map((e) => e.id)).toEqual(["x"]);
    expect(result.hasMore).toBe(false);
  });
});

describe("summarizeObject", () => {
  const info = (id: string) => classifyStripeId(id)!;

  it("summarizes a payment intent", () => {
    expect(
      summarizeObject(info("pi_1Abc"), {
        id: "pi_1Abc",
        amount: 1250,
        currency: "usd",
        status: "succeeded",
        customer: "cus_1",
        created: 1700000000,
        receipt_email: "a@b.co",
        description: "Order 6735",
      }),
    ).toEqual({
      title: "Order 6735",
      amount: "$12.50",
      status: "succeeded",
      customerId: "cus_1",
      email: "a@b.co",
      created: 1700000000,
      dashboardPath: "payments/pi_1Abc",
    });
  });

  it("formats zero-decimal amounts without dividing by 100", () => {
    expect(summarizeObject(info("in_1Abc"), { id: "in_1Abc", amount_due: 1000, currency: "jpy" }).amount).toBe(
      "¥1,000",
    );
  });

  it("uses the customer itself as the customer", () => {
    expect(
      summarizeObject(info("cus_1Abc"), { id: "cus_1Abc", name: "Lena", email: "lena@alpenhaus.ch" }),
    ).toMatchObject({ title: "Lena", customerId: "cus_1Abc", email: "lena@alpenhaus.ch" });
  });

  it("marks deleted objects", () => {
    expect(summarizeObject(info("cus_1Abc"), { id: "cus_1Abc", deleted: true })).toMatchObject({
      title: "Customer (deleted)",
      status: "deleted",
    });
  });

  it("links objects without a Dashboard page through a related object", () => {
    expect(
      summarizeObject(info("re_1Abc"), { id: "re_1Abc", charge: "ch_1Abc", payment_intent: "pi_1Abc" }).dashboardPath,
    ).toBe("payments/pi_1Abc");
    expect(summarizeObject(info("si_1Abc"), { id: "si_1Abc", subscription: "sub_1Abc" }).dashboardPath).toBe(
      "subscriptions/sub_1Abc",
    );
    expect(summarizeObject(info("txn_1Abc"), { id: "txn_1Abc", source: "po_1Abc" }).dashboardPath).toBe(
      "payouts/po_1Abc",
    );
    expect(summarizeObject(info("pm_1Abc"), { id: "pm_1Abc" }).dashboardPath).toBeNull();
  });

  it("shows a subscription's recurring total", () => {
    const subscription = {
      id: "sub_1Abc",
      status: "active",
      customer: "cus_1",
      items: {
        data: [{ quantity: 2, price: { unit_amount: 1500, currency: "eur", recurring: { interval: "month" } } }],
      },
    };
    expect(summarizeObject(info("sub_1Abc"), subscription).amount).toBe("€30.00 / month");
  });
});
