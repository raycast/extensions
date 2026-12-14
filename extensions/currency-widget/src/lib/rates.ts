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

/**
 * Resolves the rate for 1 `from` → `to`.
 * Returns `{ ok: false }` for codes neither source knows (a setup problem).
 * Throws only when no source could be reached (a network problem).
 */
export async function getRate(from: string, to: string): Promise<RateResult> {
  if (from === to) return { ok: true, rate: 1, source: "Coinbase", fetchedAt: Date.now() };

  const coinbase = await settle(coinbaseRates(from));
  if ("value" in coinbase && coinbase.value?.[to]) {
    return { ok: true, rate: coinbase.value[to], source: "Coinbase", fetchedAt: Date.now() };
  }

  const fallback = await settle(currencyApiRates(from));
  if ("value" in fallback && fallback.value?.[to]) {
    return { ok: true, rate: fallback.value[to], source: "currency-api", fetchedAt: Date.now() };
  }

  if ("error" in coinbase && "error" in fallback) throw coinbase.error;

  const knowsFrom =
    ("value" in coinbase && coinbase.value !== null) || ("value" in fallback && fallback.value !== null);
  return { ok: false, problem: `Unknown currency "${knowsFrom ? to : from}"` };
}
