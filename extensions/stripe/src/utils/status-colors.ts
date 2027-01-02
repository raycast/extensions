import { Color } from "@raycast/api";
import type Stripe from "stripe";

/**
 * Utilities for mapping Stripe statuses to Raycast colors.
 * Provides consistent visual feedback across the extension.
 */

/**
 * Gets the appropriate color for a subscription status.
 *
 * @param status - The Stripe subscription status
 * @returns Raycast Color for the status
 *
 * @example
 * ```typescript
 * getSubscriptionStatusColor("active") // Color.Green
 * getSubscriptionStatusColor("canceled") // Color.Red
 * getSubscriptionStatusColor("past_due") // Color.Orange
 * ```
 */
export const getSubscriptionStatusColor = (status: Stripe.Subscription.Status): Color => {
  const colorMap: Record<Stripe.Subscription.Status, Color> = {
    active: Color.Green,
    canceled: Color.Red,
    past_due: Color.Orange,
    unpaid: Color.Red,
    incomplete: Color.Yellow,
    incomplete_expired: Color.Red,
    trialing: Color.Blue,
    paused: Color.SecondaryText,
  };

  return colorMap[status] ?? Color.SecondaryText;
};
