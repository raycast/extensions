import { useCachedPromise } from "@raycast/utils";

interface RatesResponse {
  rates?: Record<string, number>;
}

async function fetchRates(base: string): Promise<Record<string, number> | undefined> {
  // Timeout keeps widget refreshes under Raycast's 30 s limit when the API hangs
  const response = await fetch(`https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Could not load exchange rates (${response.status})`);
  return ((await response.json()) as RatesResponse).rates;
}

// Widgets can't show the default failure toast, so they pass their own onError
export function useRates(base: string, options?: { onError?: (error: Error) => void }) {
  return useCachedPromise(fetchRates, [base], { keepPreviousData: true, ...options });
}
