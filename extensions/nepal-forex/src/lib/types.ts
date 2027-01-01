/** Exchange rate of one foreign currency against NPR, as published by Nepal Rastra Bank. */
export interface Rate {
  /** ISO 4217 code, e.g. `USD`. */
  code: string;
  /** Display name, e.g. `US Dollar`. */
  name: string;
  /** Number of foreign units the rates are quoted for (e.g. 100 for INR at NRB, 10 for JPY). */
  unit: number;
  /** NPR the bank pays for `unit` foreign units. */
  buy: number;
  /** NPR the bank charges for `unit` foreign units. */
  sell: number;
  /** Previous published buying rate, if there is one. */
  previousBuy?: number;
}

export interface RateSheet {
  /** Date the rates apply to, `YYYY-MM-DD`. */
  publishedAt: string;
  rates: Rate[];
}

/** Which single rate to show where only one fits. */
export type RateKind = "buy" | "sell";
