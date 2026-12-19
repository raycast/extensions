export type BankId = "NRB" | "NMB" | "LAXMI";

/** Exchange rate of one foreign currency against NPR, as published by a bank. */
export interface Rate {
  /** ISO 4217 code, e.g. `USD`. */
  code: string;
  /** Display name, e.g. `US Dollar`. */
  name: string;
  /** Number of foreign units the rates are quoted for (e.g. 100 for INR at NRB, 10 for JPY). */
  unit: number;
  /** NPR the bank pays for `unit` foreign units (notes of 50 and above / standard rate). */
  buy: number;
  /** NPR the bank pays for `unit` foreign units in cash notes below 50. Only set when the bank publishes a separate rate (NMB, Laxmi). */
  buySmallNotes?: number;
  /** True when `buy` has been swapped for the below-50 rate by `applyBelow50`. */
  buyIsBelow50?: boolean;
  /** NPR the bank charges for `unit` foreign units. */
  sell: number;
  /** Previous published buying rate, when the source exposes history. */
  previousBuy?: number;
}

export interface RateSheet {
  /** Bank the rates came from. Always the bank that was requested — there is no fallback. */
  bank: BankId;
  /** Publication time as given by the source, e.g. `2026-12-13` or `Dec 11, 2026 10:00 AM`. */
  publishedAt: string;
  rates: Rate[];
}

/** Which single rate to show where only one fits. */
export type RateKind = "buy" | "sell";
