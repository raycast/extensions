import fetch from "node-fetch";
import { CBAdvancedTradeClient } from "coinbase-api";
import { preferences } from "@raycast/api";
import { ENDPOINTS, COINBASE_API_BASE_URL } from "../enums";
import { formatAccounts } from "../utils";

// Coinbase Pro API keys can no longer be created. Coinbase App / Advanced Trade
// uses CDP API keys (key name + private key); coinbase-api builds the signed JWT
// for each request (ECDSA and Ed25519 keys).
const getClient = () =>
  new CBAdvancedTradeClient({
    apiKey: preferences.coinbaseApiKey.value as string,
    // Allow a private key pasted on one line with literal "\n".
    apiSecret: (preferences.coinbaseSecret.value as string).replace(/\\n/g, "\n"),
  });

export const getAccounts = async () => {
  const client = getClient();
  const accounts = [];
  let cursor: string | undefined;
  try {
    do {
      const page = await client.getAccounts({ limit: 250, cursor });
      accounts.push(...page.accounts);
      cursor = page.has_next ? page.cursor : undefined;
    } while (cursor);
  } catch (error) {
    const { message } = (error ?? {}) as { message?: string };
    throw message || "Could not load accounts. Check your CDP API key.";
  }

  return formatAccounts(
    accounts.map(({ uuid, currency, available_balance }) => ({
      id: uuid,
      currency,
      available: Number(available_balance.value),
    }))
  );
};

export const getPrice = async ({ baseCurrency, cryptoSymbol }: { baseCurrency: string; cryptoSymbol: string }) => {
  const response = await fetch(`${COINBASE_API_BASE_URL + ENDPOINTS.PRICES}/${cryptoSymbol}-${baseCurrency}/sell`);
  const { data } = (await response.json()) as any;

  return data;
};
