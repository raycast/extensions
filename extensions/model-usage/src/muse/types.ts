export interface MuseWindow {
  /** Share of the window already used, 0–100. */
  usedPercent: number;
  /** ISO time the window resets, when reported. */
  resetsAt: string | null;
}

export interface MuseUsage {
  plan: string | null;
  email: string | null;
  /**
   * False when Muse leaves out `subs_usage` — before the first prompt and while the 5-hour window
   * is idle, even if the week has usage — so neither window's state is known.
   */
  usageReported: boolean;
  /** 5-hour window; null when not reported (an unused window). */
  session: MuseWindow | null;
  weekly: MuseWindow | null;
  /** True when billing setup isn't finished. */
  requiresPayment: boolean;
}

export interface MuseError {
  type:
    | "not_configured"
    | "no_subscription"
    | "unauthorized"
    | "network_error"
    | "rate_limited"
    | "server_error"
    | "parse_error"
    | "unknown";
  message: string;
  /** When the provider asked us to come back, as epoch ms. */
  retryAt?: number;
}
