import type { Environment } from "@src/types";
import { dashboardUrl } from "@src/lib/widgets/dashboard";

/**
 * Base Dashboard URL for an account and environment, without a trailing slash, for views that append a path
 * (`${base}/payments/pi_123`). Same rule as widget links (`dashboardUrl`): Test adds "/test", and Live adds the
 * profile's "/acct_..." when it is known, so a link opens in that account instead of whichever one the browser
 * last used. No Raycast imports: unit tested in dashboard-url.test.ts.
 */
export const dashboardBaseUrl = (target: { environment: Environment; accountId?: string }): string =>
  dashboardUrl(target, "").replace(/\/+$/, "");
