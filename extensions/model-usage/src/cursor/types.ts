import type { HttpFetchError } from "../agents/http.ts";

/** An ISO-8601 timestamp as Cursor sends it. */
type IsoTime = string;

/** One Cursor meter: the share spent, the share left, and when the billing cycle starts it over. */
export type CursorRateWindow = {
  readonly usedPercent: number;
  readonly percentageRemaining: number;
  readonly resetsAt: IsoTime | null;
};

/** On-demand spend in dollars. `limitUsd` is null when no cap is set. */
export type CursorCostUsage = {
  readonly usedUsd: number;
  readonly limitUsd: number | null;
  /** Your own share when the meter shown is the team's pool. */
  readonly personalUsedUsd: number | null;
  readonly resetsAt: IsoTime | null;
};

/** Request counts from older plans, read only when the summary has no meter of its own. */
export type CursorRequestUsage = { readonly used: number; readonly limit: number; readonly usedPercent: number };

/** One reading of a Cursor account, as cached and shown. Amounts are dollars, shares are percentages. */
export type CursorUsage = {
  readonly account: string;
  readonly source: string;
  readonly total: CursorRateWindow;
  readonly auto: CursorRateWindow | null;
  readonly api: CursorRateWindow | null;
  readonly onDemand: CursorCostUsage | null;
  readonly legacyRequests: CursorRequestUsage | null;
  readonly planUsedUsd: number;
  readonly planLimitUsd: number;
  readonly billingCycleStart: IsoTime | null;
  readonly billingCycleEnd: IsoTime | null;
  readonly membershipType: string | null;
  readonly accountEmail: string | null;
  readonly accountName: string | null;
};

/** Transport failures from the shared HTTP helper, plus the two only Cursor's own code can tell. */
type CursorErrorKind = HttpFetchError["type"] | "not_configured" | "parse_error";

export type CursorError = {
  type: CursorErrorKind;
  message: string;
  /** When the provider asked us to come back, as epoch ms. */
  retryAt?: number;
  /** A muted next step shown under the message on the card. */
  hint?: string;
};
