import { type ChatConfig, isOfficialDeepSeek } from "./model.ts";

type Account = Pick<ChatConfig, "endpoint" | "apiKey">;
export type CurrencyBalance = Readonly<{
  currency: "CNY" | "USD";
  amount: string;
}>;
export type AccountBalance = Readonly<{
  available: boolean;
  balances: readonly CurrencyBalance[];
}>;
export type BalanceCapability = "supported" | "unsupported" | "missing-key";

export function balanceCapability(account: Account): BalanceCapability {
  if (!isOfficialDeepSeek(account.endpoint)) return "unsupported";
  return account.apiKey?.trim() ? "supported" : "missing-key";
}

function parseBalance(value: unknown): AccountBalance {
  if (!value || typeof value !== "object") throw new Error("Invalid balance");
  const body = value as Record<string, unknown>;
  if (
    typeof body.is_available !== "boolean" ||
    !Array.isArray(body.balance_infos)
  )
    throw new Error("Invalid balance");
  const balances: CurrencyBalance[] = [];
  for (const value of body.balance_infos as unknown[]) {
    if (!value || typeof value !== "object") throw new Error("Invalid balance");
    const { currency, total_balance: amount } = value as Record<
      string,
      unknown
    >;
    if (
      (currency !== "CNY" && currency !== "USD") ||
      typeof amount !== "string" ||
      !/^-?\d+(?:\.\d+)?$/.test(amount) ||
      balances.some((balance) => balance.currency === currency)
    )
      throw new Error("Invalid balance");
    balances.push({ currency, amount });
  }
  return { available: body.is_available, balances };
}

/** Only the official DeepSeek account supports this API. Never forward proxy keys. */
export async function getAccountBalance(
  account: Account,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<AccountBalance> {
  const key = account.apiKey?.trim();
  if (!key || balanceCapability(account) !== "supported")
    throw new Error("Account balance is not supported for this configuration.");
  try {
    signal.throwIfAborted();
    const response = await request("https://api.deepseek.com/user/balance", {
      method: "GET",
      headers: { Authorization: `Bearer ${key}` },
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    });
    if (!response.ok) throw new Error("Balance request failed");
    const balance = parseBalance(await response.json());
    signal.throwIfAborted();
    return balance;
  } catch {
    // Keep provider response bodies, credentials, and network diagnostics out of the UI.
    throw new Error("Could not retrieve account balance.");
  }
}
