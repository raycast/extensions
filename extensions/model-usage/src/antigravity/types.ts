/** A value no source reported. */
type Nullable<T> = T | null;

/** A whole percentage, 0–100. */
type Percent = number;

/** How much of one quota is left and when it refills. Model quotas and quota buckets both carry it. */
interface QuotaReading {
  percentLeft: Percent;
  /** Countdown worked out when the usage was read, such as "3h" or "unknown". */
  resetsIn: string;
  /** ISO-8601 time the quota refills; null when the window hasn't started. */
  resetAt: Nullable<string>;
}

/** What Google calls a quota group or bucket, as shown to the user. */
type Described = { displayName: string; description?: string };

/** One model's quota, from the language server's model configs (older Antigravity builds). */
export interface AntigravityModelQuota extends QuotaReading {
  label: string;
  modelId: string;
}

/** One limit inside a quota group, such as `gemini-5h` or `3p-weekly`. */
export interface AntigravityQuotaBucket extends QuotaReading, Described {
  bucketId: string;
  window: string;
}

/** Models that share limits, such as "Gemini Models" or "Claude and GPT models". */
export interface AntigravityQuotaGroup extends Described {
  buckets: AntigravityQuotaBucket[];
}

type PickedModel = Nullable<AntigravityModelQuota>;

/** Per-model quotas, from older language servers. */
interface ModelQuotas {
  /** Every model with a quota; empty when the usage came from quota groups. */
  models: AntigravityModelQuota[];
  /** Up to three models picked for display: Gemini Pro, Gemini Flash, then Claude. */
  primaryModel: PickedModel;
  secondaryModel: PickedModel;
  tertiaryModel: PickedModel;
}

export interface AntigravityUsage extends ModelQuotas {
  accountEmail: Nullable<string>;
  accountPlan: Nullable<string>;
  /** Present when Google or the CLI reported quota groups; they take precedence over the models. */
  quotaGroups?: AntigravityQuotaGroup[];
}

/** The local language server couldn't be found or reached. */
type LocalServerProblem = "not_running" | "missing_csrf" | "port_detection_failed";
/** Something answered, but not with usage we can show. */
type ReplyProblem = "api_error" | "parse_error" | "unauthorized" | "cli_outdated";
/** Worth trying again later; the last good numbers are kept meanwhile. */
type PassingProblem = "network_error" | "rate_limited" | "server_error";

export interface AntigravityError {
  type: LocalServerProblem | ReplyProblem | PassingProblem | "unknown";
  message: string;
  /** The next step, shown muted under the message on the card. */
  hint?: string;
  /** When Google asked us to come back (from Retry-After), as epoch ms. */
  retryAt?: number;
}

/** Who the Antigravity CLI is signed in as; safe to cache (no tokens). */
export interface AntigravityIdentity {
  email: Nullable<string>;
  plan: Nullable<string>;
}
