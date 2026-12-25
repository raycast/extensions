export interface DevinQuota {
  /** Share of the quota left, 0–100. */
  remainingPercent: number;
  resetsAt: string | null;
}

export interface DevinUsage {
  email: string | null;
  plan: string | null;
  /** Null when the plan has no daily quota (Max) or hides it. */
  daily: DevinQuota | null;
  weekly: DevinQuota | null;
  /** Prepaid extra-usage balance in dollars, when reported. */
  overageBalance: number | null;
}

export interface DevinError {
  type:
    "not_configured" | "unauthorized" | "network_error" | "rate_limited" | "server_error" | "parse_error" | "unknown";
  message: string;
  /** When the provider asked us to come back, as epoch ms. */
  retryAt?: number;
}
