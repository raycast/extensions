import { useCachedPromise } from "@raycast/utils";

interface RatesResponse {
  rates?: Record<string, number>;
}

async function fetchRates(base: string): Promise<Record<string, number> | undefined> {
  const response = await fetch(`https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}`);
  if (!response.ok) throw new Error(`Could not load exchange rates (${response.status})`);
  return ((await response.json()) as RatesResponse).rates;
}

export function useRates(base: string) {
  return useCachedPromise(fetchRates, [base], { keepPreviousData: true });
}
