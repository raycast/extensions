import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { InvoiceRefundClient, planInvoiceRefund } from "@src/lib/invoice-refunds";

const charge = (fields: Partial<Stripe.Charge>) =>
  ({
    id: "ch_1",
    amount: 2000,
    amount_captured: 2000,
    amount_refunded: 0,
    refunded: false,
    status: "succeeded",
    currency: "usd",
    ...fields,
  }) as Stripe.Charge;

const invoiceWith = (payment: Partial<Stripe.InvoicePayment.Payment>, amountPaid = 2000, currency = "usd") =>
  ({
    id: "in_1",
    payments: {
      data: [
        {
          status: "paid",
          amount_paid: amountPaid,
          currency,
          is_default: true,
          payment: { type: "payment_intent", ...payment },
        },
      ],
    },
  }) as unknown as Stripe.Invoice;

const stub = ({
  invoice,
  paymentIntent,
  charges = {},
}: {
  invoice?: Stripe.Invoice;
  paymentIntent?: Partial<Stripe.PaymentIntent>;
  charges?: Record<string, Stripe.Charge>;
}) => {
  const client = {
    invoices: { retrieve: vi.fn(async () => invoice) },
    paymentIntents: { retrieve: vi.fn(async () => paymentIntent) },
    charges: { retrieve: vi.fn(async (id: string) => charges[id]) },
  };
  return client as unknown as InvoiceRefundClient & typeof client;
};

describe("planInvoiceRefund", () => {
  it("fails without an invoice", async () => {
    expect(await planInvoiceRefund(stub({}), null)).toEqual({ ok: false, reason: expect.any(String) });
  });

  it("fails when the invoice has no paid payment", async () => {
    const client = stub({ invoice: { id: "in_1", payments: { data: [] } } as unknown as Stripe.Invoice });
    expect((await planInvoiceRefund(client, "in_1")).ok).toBe(false);
    expect(client.invoices.retrieve).toHaveBeenCalledWith("in_1", { expand: ["payments"] });
  });

  it("reads the charge through the payment intent and subtracts earlier partial refunds", async () => {
    const client = stub({
      invoice: invoiceWith({ payment_intent: "pi_1" }),
      paymentIntent: { id: "pi_1", latest_charge: charge({ amount_refunded: 500 }) },
    });
    const plan = await planInvoiceRefund(client, "in_1");
    expect(client.paymentIntents.retrieve).toHaveBeenCalledWith("pi_1", { expand: ["latest_charge"] });
    expect(plan).toMatchObject({ ok: true, chargeId: "ch_1", amount: 1500, amountPaid: 2000, currency: "usd" });
  });

  it("retrieves the charge when the payment intent's latest_charge is not expanded", async () => {
    const client = stub({
      invoice: invoiceWith({ payment_intent: "pi_1" }),
      paymentIntent: { id: "pi_1", latest_charge: "ch_2" },
      charges: { ch_2: charge({ id: "ch_2" }) },
    });
    expect(await planInvoiceRefund(client, "in_1")).toMatchObject({ ok: true, chargeId: "ch_2", amount: 2000 });
  });

  it("uses the invoice payment's charge directly and handles zero-decimal currencies", async () => {
    const client = stub({
      invoice: invoiceWith({ charge: "ch_jpy" }, 1000, "jpy"),
      charges: { ch_jpy: charge({ id: "ch_jpy", amount: 1000, amount_captured: 1000, amount_refunded: 300 }) },
    });
    expect(await planInvoiceRefund(client, "in_1")).toMatchObject({ ok: true, amount: 700, currency: "jpy" });
    expect(client.paymentIntents.retrieve).not.toHaveBeenCalled();
  });

  it("fails when the payment is already fully refunded", async () => {
    const client = stub({
      invoice: invoiceWith({ charge: "ch_1" }),
      charges: { ch_1: charge({ amount_refunded: 2000, refunded: true }) },
    });
    expect(await planInvoiceRefund(client, "in_1")).toEqual({
      ok: false,
      reason: "The latest payment is already fully refunded",
    });
  });
});
