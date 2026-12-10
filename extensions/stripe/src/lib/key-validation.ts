import type { Environment } from "@src/types";
import { redactSecrets } from "@src/lib/redact-secrets";

/**
 * Pure checks for API keys entered in the profile form, and classification of the errors Stripe returns when a key
 * is checked or used for a write. No Raycast or Stripe imports so it can be unit tested.
 *
 * Every message here is static or passed through {@link redactSecrets}: a key never ends up in a field error, a toast
 * or a log.
 */

export type KeyKind = "secret" | "restricted" | "publishable" | "webhook-secret" | "unknown";

export type KeyDescription = {
  kind: KeyKind;
  /** `undefined` when the key does not say (unknown format, webhook secrets). */
  environment?: Environment;
};

const KEY_PREFIX = /^(sk|rk|pk)_(test|live)_/;
const KIND_BY_PREFIX = { sk: "secret", rk: "restricted", pk: "publishable" } as const;

/** Reads the key type and environment from its prefix. Never returns any part of the key. */
export const describeKey = (key: string): KeyDescription => {
  const value = key.trim();
  const match = KEY_PREFIX.exec(value);
  if (match) {
    return { kind: KIND_BY_PREFIX[match[1] as keyof typeof KIND_BY_PREFIX], environment: match[2] as Environment };
  }
  if (value.startsWith("whsec_")) return { kind: "webhook-secret" };
  return { kind: "unknown" };
};

export const isRestrictedKey = (key: string | undefined | null): boolean =>
  !!key && describeKey(key).kind === "restricted";

const ENVIRONMENT_LABEL: Record<Environment, string> = { test: "Test", live: "Live" };

export type KeyCheck =
  | { ok: true; /** The trimmed key, or `undefined` when the field is empty. */ key: string | undefined }
  | { ok: false; error: string };

/**
 * Validates one key field locally: trims surrounding whitespace, then requires a secret (`sk_`) or restricted (`rk_`)
 * key whose environment matches the field it was entered in. An empty field is valid (the key is optional).
 */
export const validateApiKeyInput = (raw: string | undefined | null, slot: Environment): KeyCheck => {
  const key = (raw ?? "").trim();
  if (!key) return { ok: true, key: undefined };
  if (/\s/.test(key)) return { ok: false, error: "The key contains spaces or line breaks. Paste it again." };

  const { kind, environment } = describeKey(key);
  switch (kind) {
    case "publishable":
      return {
        ok: false,
        error: "Publishable keys can't read data. Use a secret (sk_) or restricted (rk_) key.",
      };
    case "webhook-secret":
      return { ok: false, error: "This is a webhook signing secret, not an API key. Use an sk_ or rk_ key." };
    case "unknown":
      return { ok: false, error: "This doesn't look like a Stripe API key. Keys start with sk_ or rk_." };
  }
  if (environment !== slot) {
    const actual = environment ? ENVIRONMENT_LABEL[environment] : "different";
    return {
      ok: false,
      error: `This is a ${actual} key. Enter it in the ${actual} API Key field, or use a ${ENVIRONMENT_LABEL[slot]} key here.`,
    };
  }
  return { ok: true, key };
};

// ------------------------------------------------------------------ Stripe errors

/** How a Stripe call failed, from the error's `type` / `statusCode` (duck typed, so no Stripe import). */
export type StripeErrorKind = "authentication" | "permission" | "connection" | "rate-limit" | "other";

export const classifyStripeError = (error: unknown): StripeErrorKind => {
  if (typeof error !== "object" || error === null) return "other";
  const { type, statusCode, code } = error as { type?: unknown; statusCode?: unknown; code?: unknown };
  if (type === "StripeAuthenticationError" || statusCode === 401) return "authentication";
  if (type === "StripePermissionError" || statusCode === 403) return "permission";
  if (type === "StripeRateLimitError" || statusCode === 429 || code === "rate_limit") return "rate-limit";
  if (type === "StripeConnectionError") return "connection";
  if (error instanceof TypeError && /fetch|network/i.test(error.message)) return "connection";
  return "other";
};

/** Shown when Stripe refuses a write with a permission error (403): usually a restricted key without write access. */
export const PERMISSION_DENIED_MESSAGE =
  "This API key isn't allowed to make this change. Restricted keys (rk_) need write permission for it: edit the key in the Stripe Dashboard, or mark the account read-only in Manage Stripe Accounts.";

/** A safe, key-free message for any error, for toasts. */
export const safeErrorMessage = (error: unknown, fallback = "Something went wrong."): string => {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const redacted = redactSecrets(message).trim();
  return redacted || fallback;
};

// ------------------------------------------------------------------ account check

/** The fields of `GET /v1/account` the profile form uses. */
export type AccountLike = {
  id: string;
  email?: string | null;
  business_profile?: { name?: string | null } | null;
  settings?: { dashboard?: { display_name?: string | null } | null } | null;
};

export type AccountCheckResult =
  /** The key works and the account could be read. */
  | { status: "ok"; accountId: string; displayName?: string }
  /** The key works but may not read the account (a restricted key without Account read access). */
  | { status: "no-permission" }
  /** Stripe rejected the key (401): revoked, rolled or mistyped. */
  | { status: "invalid"; message: string }
  /** The check itself failed (offline, rate limited, Stripe error): the key is unknown, not invalid. */
  | { status: "unreachable"; message: string };

export const INVALID_KEY_MESSAGE = "Stripe didn't accept this key. It may be mistyped, rolled or revoked.";

export const getAccountDisplayName = (account: AccountLike): string | undefined =>
  account.settings?.dashboard?.display_name?.trim() ||
  account.business_profile?.name?.trim() ||
  account.email?.trim() ||
  undefined;

/**
 * Checks a key by reading the account it belongs to. Permission errors mean the key is valid but restricted;
 * authentication errors mean it is not valid; anything else means the check could not tell.
 */
export const checkKeyAccount = async (retrieveAccount: () => Promise<AccountLike>): Promise<AccountCheckResult> => {
  try {
    const account = await retrieveAccount();
    return { status: "ok", accountId: account.id, displayName: getAccountDisplayName(account) };
  } catch (error) {
    switch (classifyStripeError(error)) {
      case "permission":
        return { status: "no-permission" };
      case "authentication":
        return { status: "invalid", message: INVALID_KEY_MESSAGE };
      case "connection":
        return { status: "unreachable", message: "Couldn't reach Stripe. Check your internet connection." };
      default:
        return { status: "unreachable", message: safeErrorMessage(error, "Stripe couldn't check the key.") };
    }
  }
};

/**
 * Default for the profile form's Read-only checkbox while the user has not touched it: on when any entered key is a
 * restricted key. Only a default: restricted keys can have write permissions too.
 */
export const suggestReadOnly = (keys: Array<string | undefined | null>): boolean =>
  keys.some((key) => isRestrictedKey(key?.trim()));

// ------------------------------------------------------------------ account id

export type AccountIdResolution = {
  /** The account id to save, or `undefined` to clear it. */
  accountId: string | undefined;
  /** True when both keys were read and the Test key belongs to another account (usually a sandbox). */
  testAccountDiffers: boolean;
};

/**
 * Decides which account id a profile keeps after its keys were checked. The id opens the Live account in the
 * Dashboard, so it only ever comes from the Live key: a Test key may belong to a sandbox with its own id.
 *
 * - Live key checked and readable: its id.
 * - Live key changed but could not be read (no permission, offline): cleared, since the old id may be another account.
 * - Live key removed: cleared.
 * - Live key unchanged (only Test rotated, or nothing checked): the previous id is kept.
 *
 * @param previousId - the id in the form before the check (may have been typed by the user).
 * @param results - the checks that ran, by environment.
 * @param liveChanged - whether the Live key was added, changed or removed.
 */
export const resolveAccountId = (
  previousId: string | undefined,
  results: Partial<Record<Environment, AccountCheckResult>>,
  liveChanged: boolean,
): AccountIdResolution => {
  const live = results.live;
  const test = results.test;
  const liveId = live?.status === "ok" ? live.accountId : undefined;
  const testDiffers = !!liveId && test?.status === "ok" && test.accountId !== liveId;
  if (liveId) return { accountId: liveId, testAccountDiffers: testDiffers };
  const previous = previousId?.trim() || undefined;
  return { accountId: liveChanged ? undefined : previous, testAccountDiffers: false };
};
