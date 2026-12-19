import type { HttpFetchError } from "../agents/http.ts";

/** How often OpenRouter resets a key's spending cap: at midnight UTC, Monday 00:00 UTC, or the 1st 00:00 UTC. */
export type OpenRouterLimitReset = "daily" | "weekly" | "monthly";

/** What a key spent in the current UTC day, week (from Monday) and month. */
export type OpenRouterKeySpend = Readonly<Record<OpenRouterLimitReset, number>>;

/** One OpenRouter reading, in credits (US dollars). */
export type OpenRouterUsage = {
  /** Which endpoint produced the numbers: the account credit ledger, or a single key's spending cap. */
  readonly source: "account" | "key";
  /** Credits purchased on the account, or the key's spending cap. Null when the key is uncapped. */
  readonly totalCredits: number | null;
  /** Credits already spent. */
  readonly totalUsage: number;
  /** Credits still available. Null when the key is uncapped, because no cap means no remainder. */
  readonly remaining: number | null;
  /** Key label, only present for key-scoped results. */
  readonly label?: string;
  /** True when the account has never purchased credits. */
  readonly isFreeTier?: boolean;
  /** How often the key's spending cap resets; absent when it never does. Only for key-scoped results. */
  readonly limitReset?: OpenRouterLimitReset;
  /** The key's spend this UTC day, week and month. Only for key-scoped results of an inference key. */
  readonly spend?: OpenRouterKeySpend;
};

/** Transport failures from the shared HTTP helper, plus the two only this provider can tell. */
type OpenRouterErrorKind = HttpFetchError["type"] | "not_configured" | "parse_error";

export type OpenRouterError = {
  type: OpenRouterErrorKind;
  message: string;
  /** When the provider asked us to come back, as epoch ms. */
  retryAt?: number;
};
