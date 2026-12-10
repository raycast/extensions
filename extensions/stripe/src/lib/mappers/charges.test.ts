import { describe, expect, it } from "vitest";
import { formatAmount } from "@src/lib/money";
import { chargeFixture } from "@src/lib/fixtures/stripe";
import { groupCharges, toChargeViewModel } from "@src/lib/mappers/charges";

describe("toChargeViewModel", () => {
  it("maps a succeeded charge", () => {
    const vm = toChargeViewModel(chargeFixture());
    expect(vm).toMatchObject({
      id: "ch_123",
      title: formatAmount(2000, "usd"),
      subtitle: "Jenny Rosen",
      iconTooltip: "Succeeded",
      kind: "succeeded",
      group: "succeeded",
      succeeded: true,
      statusLabel: "Succeeded",
      refundState: "none",
      amount: formatAmount(2000, "usd"),
      card: { label: "Visa •••• 4242", expires: "12/2030", country: "US" },
      billing: { name: "Jenny Rosen", email: "jenny@example.com", address: "1 Main St, Springfield, IL, 62701, US" },
      paymentIntentId: "pi_123",
      customerId: "cus_123",
      receiptUrl: "https://pay.stripe.com/receipts/ch_123",
    });
    expect(vm.refundedAmount).toBeUndefined();
    expect(vm.capturedAmount).toBeUndefined();
  });

  it("formats zero-decimal currencies without dividing by 100", () => {
    const vm = toChargeViewModel(chargeFixture({ amount: 5000, amount_captured: 5000, currency: "jpy" }));
    expect(vm.amount).toBe(formatAmount(5000, "jpy"));
    expect(vm.amount).toContain("5,000");
    expect(vm.amount).not.toContain("50.00");
  });

  it("marks fully refunded charges and lists them as Refunded", () => {
    const vm = toChargeViewModel(chargeFixture({ refunded: true, amount_refunded: 2000 }));
    expect(vm.kind).toBe("refunded");
    expect(vm.group).toBe("refunded");
    expect(vm.statusLabel).toBe("Succeeded · Fully Refunded");
    expect(vm.refundState).toBe("full");
    expect(vm.refundedAmount).toBe(formatAmount(2000, "usd"));
    expect(vm.iconTooltip).toBe("Succeeded · Fully Refunded");
  });

  it("marks partially refunded charges", () => {
    const vm = toChargeViewModel(chargeFixture({ amount_refunded: 500 }));
    expect(vm.kind).toBe("succeeded");
    expect(vm.group).toBe("succeeded");
    expect(vm.statusLabel).toBe("Succeeded");
    expect(vm.refundState).toBe("partial");
    expect(vm.refundedAmount).toBe(formatAmount(500, "usd"));
    expect(vm.iconTooltip).toBe("Succeeded · Partially Refunded");
  });

  it("flags disputed charges", () => {
    const vm = toChargeViewModel(chargeFixture({ disputed: true }));
    expect(vm.kind).toBe("disputed");
    expect(vm.group).toBe("disputed");
    expect(vm.iconTooltip).toBe("Disputed · Succeeded");
    expect(vm.title).toBe(formatAmount(2000, "usd"));
  });

  it("keeps refunded disputed charges under Disputed", () => {
    const vm = toChargeViewModel(chargeFixture({ disputed: true, refunded: true, amount_refunded: 2000 }));
    expect(vm.group).toBe("disputed");
  });

  it("links the payment intent's Dashboard page, or the charge's own without one", () => {
    expect(toChargeViewModel(chargeFixture()).dashboardPath).toBe("payments/pi_123");
    expect(toChargeViewModel(chargeFixture({ id: "ch_solo", payment_intent: null })).dashboardPath).toBe(
      "payments/ch_solo",
    );
  });

  it("does not show a captured amount for failed charges", () => {
    const vm = toChargeViewModel(
      chargeFixture({ status: "failed", amount_captured: 0, captured: false, description: "Order 42" }),
    );
    expect(vm.kind).toBe("failed");
    expect(vm.group).toBe("failed");
    expect(vm.subtitle).toBe("Order 42");
    expect(vm.capturedAmount).toBeUndefined();
  });

  it("shows the captured amount of uncaptured and partially captured succeeded charges", () => {
    expect(toChargeViewModel(chargeFixture({ amount_captured: 0, captured: false })).capturedAmount).toBe(
      formatAmount(0, "usd"),
    );
    expect(toChargeViewModel(chargeFixture({ amount_captured: 1500, captured: true })).capturedAmount).toBe(
      formatAmount(1500, "usd"),
    );
    expect(toChargeViewModel(chargeFixture({ status: "pending", amount_captured: 0 })).capturedAmount).toBeUndefined();
  });

  it("handles expanded and missing relations and payment details", () => {
    const vm = toChargeViewModel(
      chargeFixture({
        payment_intent: null,
        customer: null,
        receipt_url: null,
        payment_method_details: null,
        billing_details: { address: null, email: null, name: null, phone: null, tax_id: null },
        status: "pending",
      }),
    );
    expect(vm.subtitle).toBe("Pending");
    expect(vm.paymentIntentId).toBeUndefined();
    expect(vm.customerId).toBeUndefined();
    expect(vm.receiptUrl).toBeUndefined();
    expect(vm.card).toBeUndefined();
    expect(vm.billing).toEqual({ name: undefined, email: undefined, address: undefined });
  });
});

describe("groupCharges", () => {
  it("orders sections and drops empty ones", () => {
    const sections = groupCharges(
      [
        chargeFixture({ id: "ch_ok" }),
        chargeFixture({ id: "ch_disputed", disputed: true }),
        chargeFixture({ id: "ch_pending", status: "pending" }),
        chargeFixture({ id: "ch_refunded", refunded: true, amount_refunded: 2000 }),
        chargeFixture({ id: "ch_partial", amount_refunded: 500 }),
        chargeFixture({ id: "ch_failed", status: "failed" }),
      ].map(toChargeViewModel),
    );
    expect(sections.map((s) => s.title)).toEqual([
      "Disputed (1)",
      "Failed (1)",
      "Refunded (1)",
      "Successful (2)",
      "Other (1)",
    ]);
  });
  it("returns no sections for no charges", () => expect(groupCharges([])).toEqual([]));
});
