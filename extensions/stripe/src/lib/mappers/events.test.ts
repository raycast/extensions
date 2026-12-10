import { describe, expect, it } from "vitest";
import { formatAmount } from "@src/lib/money";
import { eventFixture } from "@src/lib/fixtures/stripe";
import {
  getActionReason,
  getEventCategory,
  getEventTitle,
  groupEvents,
  summarizeEventObject,
  toEventViewModel,
} from "@src/lib/mappers/events";

describe("getEventCategory / getEventTitle", () => {
  it("categorizes by object type", () => {
    expect(getEventCategory("invoice.paid")).toBe("subscription");
    expect(getEventCategory("charge.succeeded")).toBe("payment");
    expect(getEventCategory("customer.created")).toBe("customer");
    expect(getEventCategory("account.updated")).toBe("account");
    expect(getEventCategory("radar.early_fraud_warning.created")).toBe("other");
  });
  it("uses the longest matching prefix", () => {
    expect(getEventCategory("charge.dispute.created")).toBe("dispute");
    expect(getEventCategory("charge.dispute.funds_withdrawn")).toBe("dispute");
    expect(getEventCategory("charge.refund.updated")).toBe("refund");
    expect(getEventCategory("customer.subscription.created")).toBe("subscription");
    expect(getEventCategory("customer.subscription.trial_will_end")).toBe("subscription");
    expect(getEventCategory("account.external_account.created")).toBe("account");
  });
  it("matches whole segments only", () => {
    expect(getEventCategory("chargeback.created")).toBe("other");
    expect(getEventCategory("customer_cash_balance_transaction.created")).toBe("other");
  });
  it("titles and flags real subscription event types", () => {
    expect(getEventTitle("customer.subscription.trial_will_end")).toBe("Trial Ending Soon");
    expect(getActionReason("customer.subscription.trial_will_end")).toBe("Trial ending - convert customer");
    expect(getEventTitle("customer.subscription.paused")).toBe("Subscription Paused");
  });
  it("uses friendly titles and falls back to humanized parts", () => {
    expect(getEventTitle("invoice.paid")).toBe("Invoice Paid");
    expect(getEventTitle("radar.early_fraud_warning.created")).toBe("Early Fraud Warning Created");
    expect(getEventTitle("payment_intent.partially_funded")).toBe("Payment Partially Funded");
  });
});

describe("summarizeEventObject", () => {
  it("reads known fields with type guards", () => {
    expect(
      summarizeEventObject({
        id: "in_1",
        amount: 1000,
        currency: "jpy",
        status: "open",
        customer: { id: "cus_9" },
        metadata: { order: "42", nested: { no: 1 } },
      }),
    ).toEqual({
      id: "in_1",
      amount: formatAmount(1000, "jpy"),
      status: "open",
      customerId: "cus_9",
      metadata: [["order", "42"]],
    });
  });
  it("ignores amounts without a currency and non-object payloads", () => {
    expect(summarizeEventObject({ amount: 5 }).amount).toBeUndefined();
    expect(summarizeEventObject(null)).toEqual({ metadata: [] });
    expect(summarizeEventObject("x")).toEqual({ metadata: [] });
  });
});

describe("toEventViewModel", () => {
  it("maps a charge event", () => {
    const vm = toEventViewModel(eventFixture());
    expect(vm).toMatchObject({
      title: "Payment Successful",
      category: "payment",
      subtitle: formatAmount(2000, "usd"),
      requestId: "req_123",
      livemode: false,
      object: { id: "ch_123" },
      statusLabel: "Succeeded",
    });
    expect(vm.actionReason).toBeUndefined();
  });

  it("shows the amount in the row and the action reason in the icon tooltip", () => {
    const vm = toEventViewModel(
      eventFixture({
        type: "charge.failed",
        data: { object: { id: "ch_1", amount: 500, currency: "usd", status: "failed", customer: "cus_1" } },
      }),
    );
    expect(vm.title).toBe("Charge Failed");
    expect(vm.actionReason).toBe("Payment failed - contact customer");
    expect(vm.subtitle).toBe(formatAmount(500, "usd"));
    expect(vm.iconTooltip).toBe("Payment failed - contact customer");
  });

  it("uses the category as the tooltip of other events", () => {
    const vm = toEventViewModel(
      eventFixture({ type: "customer.updated", request: null, data: { object: { id: "cus_1", customer: "cus_1" } } }),
    );
    expect(vm.subtitle).toBe("");
    expect(vm.iconTooltip).toBe("Customers");
    expect(vm.requestId).toBeUndefined();
  });
});

describe("groupEvents", () => {
  it("puts action-required events first, then categories in order", () => {
    const sections = groupEvents(
      [
        eventFixture({ id: "e1", type: "customer.created" }),
        eventFixture({ id: "e2", type: "charge.succeeded" }),
        eventFixture({ id: "e3", type: "payout.failed" }),
        eventFixture({ id: "e4", type: "charge.dispute.closed" }),
      ].map(toEventViewModel),
    );
    expect(sections.map((s) => s.title)).toEqual([
      "Action Required (1)",
      "Disputes (1)",
      "Payments (1)",
      "Customers (1)",
    ]);
  });
});
