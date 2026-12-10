import { formatAmount, getCurrencyExponent, toMinorUnits } from "@src/lib/money";

/**
 * Refund amount helpers. All amounts are integers in the currency's minor unit.
 * No Raycast imports: unit tested in refunds.test.ts.
 */

/** Refund reasons accepted by `refunds.create`. */
export const REFUND_REASONS = ["requested_by_customer", "duplicate", "fraudulent"] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];

export const REFUND_REASON_LABELS: Record<RefundReason, string> = {
  requested_by_customer: "Requested by Customer",
  duplicate: "Duplicate",
  fraudulent: "Fraudulent",
};

export const isRefundReason = (value: unknown): value is RefundReason =>
  typeof value === "string" && (REFUND_REASONS as readonly string[]).includes(value);

/** The parts of a charge that decide how much of it can still be refunded. */
export type ChargeRefundState = {
  amount: number;
  /** Captured amount. Missing or 0 on uncaptured charges; falls back to `amount` when undefined. */
  amount_captured?: number;
  amount_refunded: number;
  refunded?: boolean;
  status?: string;
};

/**
 * Amount of a charge that can still be refunded: captured amount minus what was already refunded.
 * Returns 0 for failed, pending or fully refunded charges.
 */
export const getChargeRefundableAmount = (charge: ChargeRefundState): number => {
  if (charge.refunded) return 0;
  if (charge.status !== undefined && charge.status !== "succeeded") return 0;
  const captured = charge.amount_captured ?? charge.amount;
  return Math.max(0, captured - charge.amount_refunded);
};

/**
 * Refundable remainder of an invoice payment: what the invoice payment collected, capped by what is still
 * refundable on the underlying charge (earlier partial refunds reduce it).
 */
export const getInvoicePaymentRefundableAmount = (amountPaid: number, charge: ChargeRefundState): number =>
  Math.max(0, Math.min(amountPaid, getChargeRefundableAmount(charge)));

export type RefundAmountValidation = { ok: true; amount: number } | { ok: false; error: string };

/**
 * Parses a refund amount typed in major units (e.g. "12.50" USD, "1000" JPY) and checks it against the
 * refundable remainder. Returns the amount in minor units.
 */
export const parseRefundAmount = (input: string, remaining: number, currency: string): RefundAmountValidation => {
  const trimmed = input.trim().replace(/,/g, "");
  if (!trimmed) return { ok: false, error: "Enter an amount" };
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return { ok: false, error: "Enter a positive number, e.g. 12.50" };

  const exponent = getCurrencyExponent(currency);
  const decimals = trimmed.split(".")[1]?.length ?? 0;
  if (decimals > exponent) {
    return {
      ok: false,
      error: exponent === 0 ? `${currency.toUpperCase()} has no decimals` : `Use at most ${exponent} decimals`,
    };
  }

  const amount = toMinorUnits(Number(trimmed), currency);
  if (amount <= 0) return { ok: false, error: "Amount must be greater than zero" };
  if (amount > remaining) {
    return { ok: false, error: `At most ${formatAmount(remaining, currency)} can be refunded` };
  }
  return { ok: true, amount };
};
