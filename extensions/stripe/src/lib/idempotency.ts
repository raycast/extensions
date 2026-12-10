import { randomUUID } from "node:crypto";

/**
 * Idempotency keys for Stripe create calls. Generate one per user submission and pass it as the
 * `idempotencyKey` request option, so a retried request never creates a second object or refund.
 * No Raycast imports: unit tested in idempotency.test.ts.
 */

const SCOPE_PATTERN = /^[a-z0-9-]+$/;

/** Returns a key like `raycast-stripe-refund-<uuid v4>`. `scope` must be lowercase letters, digits or dashes. */
export const createIdempotencyKey = (scope: string): string => {
  if (!SCOPE_PATTERN.test(scope)) {
    throw new Error(`Invalid idempotency key scope: ${scope}`);
  }
  return `raycast-stripe-${scope}-${randomUUID()}`;
};
