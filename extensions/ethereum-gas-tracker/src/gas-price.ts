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
    // Check the rate limit first: its message also mentions an API key.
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
    ? gwei.toLocaleString(undefined, { maximumFractionDigits: 0 })
    : gwei.toLocaleString(undefined, { maximumSignificantDigits: 3 });
}

export const FAILURE_TEXT: Record<GasPriceFailure, { title: string; subtitle: string }> = {
  "api-key": { title: "Etherscan API key needed", subtitle: "Set it in the extension preferences" },
  "rate-limit": { title: "Gas price unavailable", subtitle: "Etherscan rate limit reached" },
  unavailable: { title: "Gas price unavailable", subtitle: "Try again later" },
};
