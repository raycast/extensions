export type RateSource = "Coinbase" | "currency-api";

export type RateResult =
  { ok: true; rate: number; source: RateSource; fetchedAt: number } | { ok: false; problem: string };

type RateMap = Record<string, number>;

const TIMEOUT_MS = 8000;

/** Rates for 1 unit of `from`, keyed by uppercase code. `null` means Coinbase doesn't know `from`. */
async function coinbaseRates(from: string): Promise<RateMap | null> {
  const res = await fetch(`https://api.coinbase.com/v2/exchange-rates?currency=${encodeURIComponent(from)}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`Coinbase responded ${res.status}`);

  const body = (await res.json()) as { data?: { rates?: Record<string, string> } };
  const rates: RateMap = {};
  for (const [code, value] of Object.entries(body.data?.rates ?? {})) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) rates[code.toUpperCase()] = n;
  }
  return rates;
}

const CURRENCY_API_HOSTS = [
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies",
  "https://latest.currency-api.pages.dev/v1/currencies",
];

/** Daily rates from fawazahmed0/exchange-api, tried on two mirrors. `null` means it doesn't know `from`. */
async function currencyApiRates(from: string): Promise<RateMap | null> {
  const base = from.toLowerCase();
  let lastError: unknown;

  for (const host of CURRENCY_API_HOSTS) {
    try {
      const res = await fetch(`${host}/${encodeURIComponent(base)}.json`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`currency-api responded ${res.status}`);

      const body = (await res.json()) as Record<string, unknown>;
      const raw = (body[base] ?? {}) as Record<string, unknown>;
      const rates: RateMap = {};
      for (const [code, value] of Object.entries(raw)) {
        if (typeof value === "number" && Number.isFinite(value) && value > 0) rates[code.toUpperCase()] = value;
      }
      return rates;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function settle<T>(promise: Promise<T>): Promise<{ value: T } | { error: unknown }> {
  try {
    return { value: await promise };
  } catch (error) {
    return { error };
  }
}

/** Rate for `to` in a source's map; a same-code pair is 1 as long as the source knows the code. */
function lookup(rates: RateMap | null, from: string, to: string): number | undefined {
  if (!rates) return undefined;
  return from === to ? 1 : rates[to];
}

/**
 * Resolves the rate for 1 `from` → `to`.
 * Returns `{ ok: false }` only when every source answered and none knows a code (a setup problem).
 * Throws when a source that might know the pair couldn't be reached (a network problem).
 */
export async function getRate(from: string, to: string): Promise<RateResult> {
  const coinbase = await settle(coinbaseRates(from));
  const coinbaseRate = "value" in coinbase ? lookup(coinbase.value, from, to) : undefined;
  if (coinbaseRate) return { ok: true, rate: coinbaseRate, source: "Coinbase", fetchedAt: Date.now() };

  const fallback = await settle(currencyApiRates(from));
  const fallbackRate = "value" in fallback ? lookup(fallback.value, from, to) : undefined;
  if (fallbackRate) return { ok: true, rate: fallbackRate, source: "currency-api", fetchedAt: Date.now() };

  // An unreachable source might have known the pair, so this isn't a settings problem.
  if ("error" in coinbase) throw coinbase.error;
  if ("error" in fallback) throw fallback.error;

  const knowsFrom = coinbase.value !== null || fallback.value !== null;
  return { ok: false, problem: `Unknown currency "${knowsFrom ? to : from}"` };
}
