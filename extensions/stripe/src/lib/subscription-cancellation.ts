import type Stripe from "stripe";

/**
 * Cancellation state of a subscription and the update params to undo a scheduled cancellation.
 * No Raycast imports: unit tested in subscription-cancellation.test.ts.
 */

export type CancellationState =
  /** Can be cancelled. */
  | { kind: "active" }
  /** Will end on `cancelAt` (unix seconds) unless resumed. */
  | { kind: "scheduled"; cancelAt: number | null }
  /** Already ended; nothing to cancel or resume. */
  | { kind: "ended" };

type CancellationFields = Pick<Stripe.Subscription, "status" | "cancel_at" | "cancel_at_period_end">;

const ENDED_STATUSES: ReadonlySet<Stripe.Subscription.Status> = new Set(["canceled", "incomplete_expired"]);

/**
 * `periodEnd` is the end of the current billing period (see `getCurrentPeriodEnd`), used as the end date
 * when `cancel_at_period_end` is set but `cancel_at` is not filled in.
 */
export const getCancellationState = (subscription: CancellationFields, periodEnd: number | null): CancellationState => {
  if (ENDED_STATUSES.has(subscription.status)) return { kind: "ended" };
  if (subscription.cancel_at_period_end) return { kind: "scheduled", cancelAt: subscription.cancel_at ?? periodEnd };
  if (subscription.cancel_at) return { kind: "scheduled", cancelAt: subscription.cancel_at };
  return { kind: "active" };
};

/** Update params that remove a scheduled cancellation, whichever way it was scheduled. */
export const getResumeParams = (subscription: CancellationFields): Stripe.SubscriptionUpdateParams =>
  subscription.cancel_at_period_end ? { cancel_at_period_end: false } : { cancel_at: "" };
