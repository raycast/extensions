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

/**
 * Reuses one idempotency key per request until it succeeds. A request that timed out (or failed with a network error)
 * may still have been processed by Stripe; retrying it with the same key returns the original result instead of
 * creating a second refund. After a success the key is dropped, so a later, deliberate refund gets a new key.
 *
 * `request` identifies the exact request (e.g. charge id, amount and reason): Stripe rejects a reused key sent with
 * different parameters, so a changed amount gets its own key. Keep one store per form or list instance.
 */
export type IdempotencyKeyStore = {
  /** The key for `request`: the same key until {@link IdempotencyKeyStore.succeeded} is called for it. */
  keyFor: (request: string) => string;
  /** Drops the key of a request that succeeded. */
  succeeded: (request: string) => void;
};

export const createIdempotencyKeyStore = (scope: string): IdempotencyKeyStore => {
  // Validate the scope up front, not on first use.
  createIdempotencyKey(scope);
  const keys = new Map<string, string>();
  return {
    keyFor: (request) => {
      let key = keys.get(request);
      if (!key) {
        key = createIdempotencyKey(scope);
        keys.set(request, key);
      }
      return key;
    },
    succeeded: (request) => {
      keys.delete(request);
    },
  };
};
