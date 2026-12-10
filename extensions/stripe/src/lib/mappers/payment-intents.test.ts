import { describe, expect, it } from "vitest";
import { formatAmount } from "@src/lib/money";
import { paymentIntentFixture } from "@src/lib/fixtures/stripe";
import {
  getPaymentIntentStatusLabel,
  groupPaymentIntents,
  paymentIntentRequiresAction,
  toPaymentIntentViewModel,
} from "@src/lib/mappers/payment-intents";

describe("toPaymentIntentViewModel", () => {
  it("maps a succeeded payment intent", () => {
    const vm = toPaymentIntentViewModel(paymentIntentFixture({ metadata: { order_id: "42" } }));
    expect(vm).toMatchObject({
      id: "pi_123",
      title: formatAmount(2000, "usd"),
      subtitle: "Completed",
      group: "succeeded",
      receivedAmount: formatAmount(2000, "usd"),
      paymentMethodId: "pm_123",
      customerId: "cus_123",
      metadata: [["order_id", "42"]],
    });
    expect(vm.capturableAmount).toBeUndefined();
    expect(vm.lastError).toBeUndefined();
  });

  it("maps a failed payment intent to Action Required with the decline message", () => {
    const vm = toPaymentIntentViewModel(
      paymentIntentFixture({
        status: "requires_payment_method",
        amount_received: 0,
        last_payment_error: { message: "Your card was declined." },
      }),
    );
    expect(vm.group).toBe("action_required");
    expect(vm.statusLabel).toBe("Awaiting Payment");
    expect(vm.receivedAmount).toBeUndefined();
    expect(vm.lastError).toBe("Your card was declined.");
  });

  it("shows the capturable amount for uncaptured intents", () => {
    const vm = toPaymentIntentViewModel(
      paymentIntentFixture({ status: "requires_capture", amount_received: 0, amount_capturable: 2000 }),
    );
    expect(vm.capturableAmount).toBe(formatAmount(2000, "usd"));
    expect(vm.statusLabel).toBe("Ready to Capture");
  });

  it("formats zero-decimal and three-decimal currencies", () => {
    expect(toPaymentIntentViewModel(paymentIntentFixture({ amount: 1500, currency: "krw" })).amount).toBe(
      formatAmount(1500, "krw"),
    );
    expect(toPaymentIntentViewModel(paymentIntentFixture({ amount: 1234, currency: "kwd" })).amount).toBe(
      formatAmount(1234, "kwd"),
    );
  });

  it("keeps canceled_at and the description", () => {
    const vm = toPaymentIntentViewModel(
      paymentIntentFixture({ status: "canceled", canceled_at: 1_733_100_000, description: "Order 42" }),
    );
    expect(vm.subtitle).toBe("Order 42");
    expect(vm.canceledAt).toBe(1_733_100_000);
    expect(vm.group).toBe("canceled");
  });
});

describe("status helpers", () => {
  it("labels unknown statuses as-is", () => expect(getPaymentIntentStatusLabel("weird")).toBe("weird"));
  it("detects statuses that need action", () => {
    expect(paymentIntentRequiresAction("requires_action")).toBe(true);
    expect(paymentIntentRequiresAction("succeeded")).toBe(false);
  });
});

describe("groupPaymentIntents", () => {
  it("orders sections and drops empty ones", () => {
    const sections = groupPaymentIntents(
      [
        paymentIntentFixture({ id: "pi_1" }),
        paymentIntentFixture({ id: "pi_2", status: "requires_action" }),
        paymentIntentFixture({ id: "pi_3", status: "processing" }),
      ].map(toPaymentIntentViewModel),
    );
    expect(sections.map((s) => s.title)).toEqual(["Action Required (1)", "Processing (1)", "Completed (1)"]);
  });
});
