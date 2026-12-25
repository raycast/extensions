import { formatRate, NPR } from "./currency";
import { Rate, RateKind } from "./types";

/** NPR per `rate.unit` foreign units for a single-rate view. */
export function rateValue(rate: Rate, kind: RateKind): number {
  return kind === "sell" ? rate.sell : rate.buy;
}

const RATE_LABEL: Record<RateKind, string> = { buy: "Buying", sell: "Selling" };

/** Display name of a rate: `Buying` or `Selling`. */
export function rateLabel(kind: RateKind): string {
  return RATE_LABEL[kind];
}

/** Uses the below-50 cash buying rate where the bank publishes one; other rates are unchanged. */
export function applyBelow50(rate: Rate): Rate {
  return rate.buySmallNotes === undefined ? rate : { ...rate, buy: rate.buySmallNotes, buyIsBelow50: true };
}

export const SMALL_NOTE_LABEL = "Buying (Notes of below Deno 50)";
export const LARGE_NOTE_LABEL = "Buying (Notes of Deno 50 and above)";
export const SMALL_NOTE_SHORT = "Buying (below 50)";
export const LARGE_NOTE_SHORT = "Buying (50 and above)";

/** `Buying`, or the below-50 label when the below-50 rate is in use. */
export function buyLabel(rate: Rate): string {
  return rate.buyIsBelow50 ? SMALL_NOTE_LABEL : rateLabel("buy");
}

/** NPR for one foreign unit at the chosen rate. */
function nprPerUnit(rate: Rate, kind: RateKind): number {
  return rateValue(rate, kind) / rate.unit;
}

/**
 * Converts `amount` of `from` into `to` through NPR, using the bank's buy or sell rate for both legs.
 * Returns `undefined` when either currency is unknown.
 */
export function convert(
  amount: number,
  from: string,
  to: string,
  rates: ReadonlyMap<string, Rate>,
  kind: RateKind,
): number | undefined {
  if (from === to) return amount;

  let npr = amount;
  if (from !== NPR) {
    const source = rates.get(from);
    if (!source) return undefined;
    npr = amount * nprPerUnit(source, kind);
  }
  if (to === NPR) return npr;

  const target = rates.get(to);
  if (!target) return undefined;
  const perUnit = nprPerUnit(target, kind);
  return perUnit > 0 ? npr / perUnit : undefined;
}

export interface ParsedQuery {
  amount: number;
  /** Currency typed after the amount, e.g. `100 usd`. */
  code?: string;
}

const SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, l: 1e5, cr: 1e7 };

/**
 * Parses search text such as `1600`, `1,600.50`, `2.5k`, `1l` (lakh), `1cr` (crore) or `100 usd`.
 * Returns `undefined` for empty or invalid input.
 */
export function parseQuery(text: string): ParsedQuery | undefined {
  const match = text
    .trim()
    .toLowerCase()
    .match(/^(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(k|m|l|cr)?\s*([a-z]{3})?$/);
  if (!match) return undefined;

  const amount = Number(match[1].replace(/,/g, "")) * (match[2] ? SUFFIX[match[2]] : 1);
  if (!Number.isFinite(amount) || amount <= 0) return undefined;
  return { amount, code: match[3]?.toUpperCase() };
}

/** Short-labelled rates, one per line, for widget tooltips. The below-50 line shows only when Small Note applies. */
export function rateHover(rate: Rate, showSmall: boolean): string {
  const small = showSmall ? rate.buySmallNotes : undefined;
  const lines: [string, number][] =
    small !== undefined
      ? [
          [SMALL_NOTE_SHORT, small],
          [LARGE_NOTE_SHORT, rate.buy],
        ]
      : [[rateLabel("buy"), rate.buy]];
  lines.push([rateLabel("sell"), rate.sell]);
  return lines.map(([label, value]) => `${label}: Rs ${formatRate(value)}`).join("\n");
}
