import type { Environment } from "@src/types";

/**
 * Stripe Dashboard links for widgets. No Raycast imports here, so this module is unit tested.
 */

const BASE_URL = "https://dashboard.stripe.com";
const ACCOUNT_ID = /^acct_[A-Za-z0-9]+$/;

/**
 * A Dashboard URL for `path` (e.g. "payments", "disputes/dp_123") in the target's account and environment: Test adds
 * "/test", and a profile with an account id opens that account, so a link never lands in another account.
 */
export const dashboardUrl = (
  target: { environment: Environment; accountId?: string },
  path: string,
  query?: Record<string, string>,
): string => {
  const account = target.accountId && ACCOUNT_ID.test(target.accountId) ? `/${target.accountId}` : "";
  const mode = target.environment === "test" ? "/test" : "";
  const search = query ? `?${new URLSearchParams(query).toString()}` : "";
  return `${BASE_URL}${account}${mode}/${path.replace(/^\/+/, "")}${search}`;
};
