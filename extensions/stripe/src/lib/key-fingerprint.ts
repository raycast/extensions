import { createHash } from "node:crypto";

/**
 * A short, non-reversible identifier for an API key, for cache keys and scope checks. Two different keys
 * (e.g. a profile whose key was swapped to another Stripe account) get different fingerprints, and the key
 * itself never ends up in a cache key, log or storage. Empty or missing keys return "none".
 */
export const getKeyFingerprint = (apiKey: string | undefined | null): string =>
  apiKey ? createHash("sha256").update(apiKey).digest("hex").slice(0, 16) : "none";
