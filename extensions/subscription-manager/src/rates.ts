import { useCachedPromise } from "@raycast/utils";

interface RatesResponse {
  rates?: Record<string, number>;
}

// Both hosts serve the ECB reference rates in the same shape. The second one is only asked when
// Frankfurter fails, so totals don't lose every foreign-currency subscription during an outage.
const RATE_URLS = [
  "https://api.frankfurter.app/latest?from=",
  "https://allratestoday.com/api/compat/frankfurter/latest?from=",
];

export async function fetchRates(base: string): Promise<Record<string, number> | undefined> {
  for (const url of RATE_URLS) {
    try {
      const response = await fetch(url + encodeURIComponent(base), { signal: AbortSignal.timeout(10000) });
      if (!response.ok) continue;
      const data = (await response.json()) as RatesResponse;
      if (data.rates && Object.keys(data.rates).length > 0) return data.rates;
    } catch {
      // try the next host
    }
  }
  throw new Error("Could not load exchange rates");
}

export function useRates(base: string) {
  return useCachedPromise(fetchRates, [base], { keepPreviousData: true });
}
