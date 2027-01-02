import { currencyName } from "./currency";
import { recentNepalDates } from "./dates";
import { Rate, RateSheet } from "./types";

export const BANK_NAME = "Nepal Rastra Bank";
export const BANK_WEBSITE = "https://www.nrb.org.np/forex/";

const API_URL = "https://www.nrb.org.np/api/forex/v1/rates";
const TIMEOUT_MS = 12_000;
/** Nothing is published on holidays, and Dashain/Tihar closures can run past a week. */
const LOOKBACK_DAYS = 14;

interface NrbResponse {
  data: {
    payload: Array<{
      date: string;
      rates: Array<{
        currency: { iso3: string; name: string; unit: number };
        buy: string;
        sell: string;
      }>;
    }>;
  };
}

/**
 * Latest rates from Nepal Rastra Bank's public API. Asks for the last two weeks and uses the newest published day;
 * the day before it gives the change.
 */
export async function fetchRateSheet(): Promise<RateSheet> {
  const dates = recentNepalDates(LOOKBACK_DAYS);
  const query = new URLSearchParams({
    page: "1",
    per_page: String(LOOKBACK_DAYS),
    from: dates[dates.length - 1],
    to: dates[0],
  });
  const response = await fetch(`${API_URL}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${BANK_NAME} responded with ${response.status}.`);

  const { data } = (await response.json()) as NrbResponse;
  const [latest, previous] = data.payload
    .filter((day) => day.rates.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!latest) throw new Error(`${BANK_NAME} published no rates in the last ${LOOKBACK_DAYS} days.`);

  const previousBuy = new Map(previous?.rates.map((r) => [r.currency.iso3, Number(r.buy)]));
  const rates: Rate[] = latest.rates.map((r) => ({
    code: r.currency.iso3,
    name: currencyName(r.currency.iso3, r.currency.name),
    unit: r.currency.unit,
    buy: Number(r.buy),
    sell: Number(r.sell),
    previousBuy: previousBuy.get(r.currency.iso3),
  }));

  return { publishedAt: latest.date, rates };
}
