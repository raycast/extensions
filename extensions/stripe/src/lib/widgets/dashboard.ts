import type { Environment } from "@src/types";

/**
 * Stripe Dashboard links for widgets. No Raycast imports here, so this module is unit tested.
 */

const BASE_URL = "https://dashboard.stripe.com";
const ACCOUNT_ID = /^acct_[A-Za-z0-9]+$/;

/**
 * A Dashboard URL for `path` (e.g. "payments", "disputes/dp_123") in the target's account and environment: Test adds
 * "/test", and in Live a profile with an account id opens that account, so a link never lands in another account.
 * The stored id is the Live account's; a Test key may belong to a sandbox with its own id, so Test links omit it.
 */
export const dashboardUrl = (
  target: { environment: Environment; accountId?: string },
  path: string,
  query?: Record<string, string>,
): string => {
  const account =
    target.environment === "live" && target.accountId && ACCOUNT_ID.test(target.accountId)
      ? `/${target.accountId}`
      : "";
  const mode = target.environment === "test" ? "/test" : "";
  const search = query ? `?${new URLSearchParams(query).toString()}` : "";
  return `${BASE_URL}${account}${mode}/${path.replace(/^\/+/, "")}${search}`;
};
