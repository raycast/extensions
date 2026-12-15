export interface ClaudeRateWindow {
  percentageRemaining: number;
  resetsIn: string | null;
  /** Absolute reset time (ISO), so consumers can count down from cached data. Absent in older caches. */
  resetsAt?: string | null;
}

export interface ClaudeExtraUsage {
  used: number;
  limit: number;
  currency: string;
}

/** Who a config dir is signed in as, read from Claude Code's own config. */
export interface ClaudeAccountIdentity {
  accountUuid?: string;
  organizationUuid?: string;
  email: string | null;
  displayName: string | null;
  organizationName: string | null;
}

export interface ClaudeUsage {
  plan: string;
  fiveHour: ClaudeRateWindow | null;
  sevenDay: ClaudeRateWindow | null;
  modelWindows: Record<string, ClaudeRateWindow>;
  extraUsage: ClaudeExtraUsage | null;
  identity: ClaudeAccountIdentity | null;
}

export interface ClaudeError {
  type: "not_configured" | "missing_scope" | "unauthorized" | "network_error" | "parse_error" | "unknown";
  message: string;
}
