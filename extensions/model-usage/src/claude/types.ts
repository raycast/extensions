type Nullable<T> = T | null;

/** An absolute time as ISO 8601. */
type IsoTime = string;

/**
 * One usage window as Claude reports it. `resetsIn` is the countdown at fetch time; `resetsAt`
 * lets views count down from cached data (older caches lack it).
 */
export type ClaudeRateWindow = {
  percentageRemaining: number;
  resetsIn: Nullable<string>;
  resetsAt?: Nullable<IsoTime>;
};

/** Pay-as-you-go spend in major units; `limit` is the monthly cap, null when none is set. */
export type ClaudeExtraUsage = { used: number; limit: Nullable<number>; currency: string };

/** The signed-in account of a config dir, as Claude Code records it in `.claude.json`. */
export type ClaudeAccountIdentity = { accountUuid?: string; organizationUuid?: string } & Record<
  "email" | "displayName" | "organizationName",
  Nullable<string>
>;

export type ClaudeUsage = {
  plan: string;
  /** The five-hour session window. */
  fiveHour: Nullable<ClaudeRateWindow>;
  /** The all-models weekly window. */
  sevenDay: Nullable<ClaudeRateWindow>;
  /** Model-scoped weekly windows keyed by lower-case model name, e.g. `fable`. */
  modelWindows: Record<string, ClaudeRateWindow>;
  extraUsage: Nullable<ClaudeExtraUsage>;
  identity: Nullable<ClaudeAccountIdentity>;
  /** One expiry (ISO) per manual limit reset the account can claim. Read at most hourly; absent when never read. */
  limitResets?: IsoTime[];
};

export type ClaudeErrorType =
  | "not_configured"
  | "missing_scope"
  | "unauthorized"
  | "network_error"
  | "rate_limited"
  | "server_error"
  | "parse_error"
  | "unknown";

export type ClaudeError = {
  type: ClaudeErrorType;
  message: string;
  /** Epoch ms the provider asked us to wait until. */
  retryAt?: number;
  /** A muted line under the message on the card, e.g. what to do next. */
  hint?: string;
};
