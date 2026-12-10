import type Stripe from "stripe";
import { getInvoiceRefundTarget } from "@src/lib/subscriptions";
import { getInvoicePaymentRefundableAmount } from "@src/lib/refunds";

/**
 * Works out what "refund the last payment" of an invoice would actually refund, before asking the user.
 * No Raycast imports: unit tested with a stub client in invoice-refunds.test.ts.
 */

export type InvoiceRefundPlan =
  | {
      ok: true;
      invoice: Stripe.Invoice;
      /** Charge to pass to `refunds.create`. */
      chargeId: string;
      /** Refundable remainder in minor units: invoice payment amount minus refunds already made. */
      amount: number;
      /** What the invoice payment collected, in minor units. */
      amountPaid: number;
      currency: string;
    }
  | { ok: false; reason: string };

/** The subset of the Stripe client this needs, so tests can pass a stub. */
export type InvoiceRefundClient = {
  invoices: Pick<Stripe["invoices"], "retrieve">;
  paymentIntents: Pick<Stripe["paymentIntents"], "retrieve">;
  charges: Pick<Stripe["charges"], "retrieve">;
};

const loadCharge = async (
  stripe: InvoiceRefundClient,
  target: { paymentIntentId?: string; chargeId?: string },
): Promise<Stripe.Charge | null> => {
  if (target.chargeId) return stripe.charges.retrieve(target.chargeId);
  if (!target.paymentIntentId) return null;
  const paymentIntent = await stripe.paymentIntents.retrieve(target.paymentIntentId, { expand: ["latest_charge"] });
  const charge = paymentIntent.latest_charge;
  if (!charge) return null;
  return typeof charge === "string" ? stripe.charges.retrieve(charge) : charge;
};

export const planInvoiceRefund = async (
  stripe: InvoiceRefundClient,
  invoiceId: string | null | undefined,
): Promise<InvoiceRefundPlan> => {
  if (!invoiceId) return { ok: false, reason: "This subscription has no invoice yet" };
  const invoice = await stripe.invoices.retrieve(invoiceId, { expand: ["payments"] });
  const target = getInvoiceRefundTarget(invoice);
  if (!target) return { ok: false, reason: "The latest invoice has no paid payment" };

  const charge = await loadCharge(stripe, target);
  if (!charge) return { ok: false, reason: "No charge found for the latest invoice payment" };

  const amount = getInvoicePaymentRefundableAmount(target.amountPaid, charge);
  if (amount <= 0) return { ok: false, reason: "The latest payment is already fully refunded" };

  return { ok: true, invoice, chargeId: charge.id, amount, amountPaid: target.amountPaid, currency: target.currency };
};
