export interface VercelTokenPassWindow {
  /** Maximum allowance for one 5-hour window, in USD. */
  limit: number;
  /** Allowance used in the current 5-hour window, in USD. */
  used: number;
  /** Percentage of the 5-hour window remaining (0–100), or null when the limit is not positive. */
  percentageRemaining: number | null;
  /** When the current window started (ISO 8601), or null when no window is active. */
  startedAt: string | null;
  /** When the current window resets (ISO 8601), or null when no window is active. */
  resetsAt: string | null;
}

export interface VercelTokenPassUsage {
  /** Monthly Token Pass allowance remaining, in USD. */
  remaining: number;
  /** Monthly Token Pass grant, in USD, when the API reports it. */
  granted: number | null;
  /** Percentage of the monthly allowance remaining (0–100), or null when the grant is unknown. */
  percentageRemaining: number | null;
  /** When the monthly allowance resets (ISO 8601), or null when unreported. */
  resetsAt: string | null;
  /** 5-hour window on Token Pass ($5 tier). Null for Token Pass Plus or when no window is reported. */
  window: VercelTokenPassWindow | null;
}

export interface VercelTokenPassError {
  type:
    | "not_configured"
    | "no_token_pass"
    | "unavailable"
    | "unauthorized"
    | "forbidden"
    | "network_error"
    | "parse_error"
    | "unknown";
  message: string;
}
