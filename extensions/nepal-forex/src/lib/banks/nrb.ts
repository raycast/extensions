import { currencyName, normalizeCode } from "../currency";
import { isPositive, LOOKBACK_DAYS, recentNepalDates, request, SourceError, toNumber } from "../http";
import { Rate, RateSheet } from "../types";

interface NrbResponse {
  data?: {
    payload?: Array<{
      date: string;
      rates?: Array<{
        currency: { iso3: string; name: string; unit: number };
        buy: string;
        sell: string;
      }>;
    }> | null;
  };
}

/**
 * Nepal Rastra Bank's public forex API. Asks for the last two weeks (Nepal time) and uses the newest published day,
 * so weekends and holidays resolve to the last working day; the day before it gives the change.
 */
export async function fetchNrb(): Promise<RateSheet> {
  const dates = recentNepalDates(LOOKBACK_DAYS);
  const url = new URL("https://www.nrb.org.np/api/forex/v1/rates");
  url.searchParams.set("page", "1");
  url.searchParams.set("per_page", String(LOOKBACK_DAYS + 1));
  url.searchParams.set("from", dates[dates.length - 1]);
  url.searchParams.set("to", dates[0]);

  const response = await request(url.toString(), { headers: { Accept: "application/json" } });
  const json = (await response.json()) as NrbResponse;

  const days = (json.data?.payload ?? [])
    .filter((day) => day.rates && day.rates.length > 0 && day.date <= dates[0])
    .sort((a, b) => b.date.localeCompare(a.date));

  const [latest, previous] = days;
  if (!latest?.rates) throw new SourceError(`No rates published in the last ${LOOKBACK_DAYS} days.`);

  const previousBuy = new Map<string, number>();
  for (const r of previous?.rates ?? []) {
    previousBuy.set(normalizeCode(r.currency.iso3), toNumber(r.buy));
  }

  const rates: Rate[] = [];
  for (const r of latest.rates) {
    const code = normalizeCode(r.currency.iso3);
    const buy = toNumber(r.buy);
    const sell = toNumber(r.sell);
    if (!code || !isPositive(buy) || !isPositive(sell)) continue;
    const prev = previousBuy.get(code);
    rates.push({
      code,
      name: currencyName(code, r.currency.name),
      unit: r.currency.unit || 1,
      buy,
      sell,
      previousBuy: prev !== undefined && isPositive(prev) ? prev : undefined,
    });
  }

  return { bank: "NRB", publishedAt: latest.date, rates };
}
