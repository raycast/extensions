export const GAS_TRACKER_URL = "https://etherscan.io/gastracker";

// Etherscan API V2 gas oracle for Ethereum mainnet (chainid 1).
const GAS_ORACLE_URL = "https://api.etherscan.io/v2/api?chainid=1&module=gastracker&action=gasoracle";

// Gas prices in Gwei, as the decimal strings Etherscan returns them (for example "0.208346141").
export type GasPrices = {
  low: string;
  average: string;
  high: string;
};

export type GasPriceFailure = "api-key" | "rate-limit" | "unavailable";

export type GasPriceResult = { ok: true; prices: GasPrices } | { ok: false; reason: GasPriceFailure };

const GWEI = /^\d+(\.\d+)?$/;

function isGwei(value: unknown): value is string {
  return typeof value === "string" && GWEI.test(value) && Number.isFinite(Number(value));
}

export function parseGasOracleResponse(body: unknown): GasPriceResult {
  if (typeof body !== "object" || body === null) return { ok: false, reason: "unavailable" };
  const { status, result } = body as { status?: unknown; result?: unknown };

  if (status !== "1") {
    const text = typeof result === "string" ? result.toLowerCase() : "";
    // Check the rate limit first. Etherscan's rate-limit message, "Max rate limit reached, please use API Key
    // for higher rate limit", is also sent to requests with a valid key (docs: common-error-messages#max-rate-limit).
    if (text.includes("rate limit")) return { ok: false, reason: "rate-limit" };
    if (text.includes("api key")) return { ok: false, reason: "api-key" };
    return { ok: false, reason: "unavailable" };
  }

  if (typeof result !== "object" || result === null) return { ok: false, reason: "unavailable" };
  const { SafeGasPrice, ProposeGasPrice, FastGasPrice } = result as Record<string, unknown>;
  if (!isGwei(SafeGasPrice) || !isGwei(ProposeGasPrice) || !isGwei(FastGasPrice)) {
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, prices: { low: SafeGasPrice, average: ProposeGasPrice, high: FastGasPrice } };
}

// One request to the gas oracle. Never throws: network errors, timeouts and bad bodies become failures.
export async function fetchGasPrices(apiKey: string, timeoutMs = 10_000): Promise<GasPriceResult> {
  const url = `${GAS_ORACLE_URL}&apikey=${encodeURIComponent(apiKey.trim())}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (response.status === 429) return { ok: false, reason: "rate-limit" };
    if (!response.ok) return { ok: false, reason: "unavailable" };
    return parseGasOracleResponse(await response.json());
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

// Short display value: whole Gwei from 100 up, otherwise three significant digits ("0.208", "15.7").
export function formatGwei(value: string): string {
  const gwei = Number(value);
  return gwei >= 100
    ? gwei.toLocaleString("en-US", { maximumFractionDigits: 0 })
    : gwei.toLocaleString("en-US", { maximumSignificantDigits: 3 });
}

export const FAILURE_TEXT: Record<GasPriceFailure, { title: string; subtitle: string }> = {
  "api-key": { title: "Etherscan API key not valid", subtitle: "Set it in the extension preferences" },
  "rate-limit": { title: "Gas price unavailable", subtitle: "Etherscan rate limit reached" },
  unavailable: { title: "Gas price unavailable", subtitle: "Try again later" },
};

// Last good prices, kept in the extension Cache under a widget key so a failed run can show them as stale.
export type CachedPrices = { prices: GasPrices; fetchedAt: number };

// Older cached prices are not a useful gas price any more.
export const STALE_MAX_AGE_MS = 60 * 60 * 1000;

export function parseCachedPrices(raw: string | undefined, now: number): CachedPrices | undefined {
  if (!raw) return undefined;
  try {
    const { prices, fetchedAt } = JSON.parse(raw) as Partial<CachedPrices>;
    if (typeof fetchedAt !== "number" || !Number.isFinite(fetchedAt)) return undefined;
    if (fetchedAt > now || now - fetchedAt > STALE_MAX_AGE_MS) return undefined;
    if (!prices || !isGwei(prices.low) || !isGwei(prices.average) || !isGwei(prices.high)) return undefined;
    return { prices: { low: prices.low, average: prices.average, high: prices.high }, fetchedAt };
  } catch {
    return undefined;
  }
}

export type GasPriceCard =
  | { kind: "prices"; prices: GasPrices; fetchedAt?: number }
  | { kind: "empty"; reason: GasPriceFailure };

// Fresh prices on success. On failure, the last good prices (fetchedAt set = stale), except for a key problem.
export function cardFor(result: GasPriceResult, cached: CachedPrices | undefined): GasPriceCard {
  if (result.ok) return { kind: "prices", prices: result.prices };
  if (result.reason !== "api-key" && cached) return { kind: "prices", ...cached };
  return { kind: "empty", reason: result.reason };
}

export type GasPriceStat = { id: string; title: string; value: string; tooltip: string; isStale: boolean };

// Average first: quarter-width cards show only the first number.
export function statsFor(card: GasPriceCard | undefined): GasPriceStat[] {
  if (card?.kind !== "prices") return [];
  const { prices, fetchedAt } = card;
  const time =
    fetchedAt === undefined
      ? ""
      : new Date(fetchedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return [
    { id: "average", title: "Average", value: prices.average },
    { id: "low", title: "Low", value: prices.low },
    { id: "high", title: "High", value: prices.high },
  ].map((stat) => ({
    ...stat,
    value: `${formatGwei(stat.value)} Gwei`,
    tooltip: time ? `Last known value from ${time}: ${stat.value} Gwei` : `${stat.value} Gwei`,
    isStale: fetchedAt !== undefined,
  }));
}
