import { RateQuote } from "./types";

export type CryptoProviderId =
  "coingecko" | "coinmarketcap" | "binance" | "tradingview" | "google-finance" | "yahoo-finance" | "coinbase";

export type FiatProviderId = "yahoo-finance" | "google-finance" | "tradingview" | "wise" | "xe";

interface ProviderDefinition {
  title: string;
  buildUrl: (quote: RateQuote) => string;
}

const CMC_SLUG_OVERRIDES: Record<string, string> = {
  ripple: "xrp",
  binancecoin: "bnb",
  "avalanche-2": "avalanche",
  "the-open-network": "gram",
  "matic-network": "polygon",
  "polygon-ecosystem-token": "polygon-ecosystem-token",
  "shiba-inu": "shiba-inu",
  "wrapped-bitcoin": "wrapped-bitcoin",
};

const COINGECKO_SLUG_OVERRIDES: Record<string, string> = {
  "the-open-network": "gram",
};

const COINBASE_SLUG_OVERRIDES: Record<string, string> = {
  ripple: "xrp",
  binancecoin: "bnb",
  "avalanche-2": "avalanche",
  "the-open-network": "toncoin",
  "usd-coin": "usdc",
};

function cryptoSlug(quote: RateQuote, overrides?: Record<string, string>): string {
  const raw = quote.coinId || quote.label.toLowerCase();
  return overrides?.[raw] ?? raw;
}

export const CRYPTO_PROVIDERS: Record<CryptoProviderId, ProviderDefinition> = {
  coingecko: {
    title: "CoinGecko",
    buildUrl: (quote) =>
      `https://www.coingecko.com/en/coins/${encodeURIComponent(cryptoSlug(quote, COINGECKO_SLUG_OVERRIDES))}`,
  },
  coinmarketcap: {
    title: "CoinMarketCap",
    buildUrl: (quote) =>
      `https://coinmarketcap.com/currencies/${encodeURIComponent(cryptoSlug(quote, CMC_SLUG_OVERRIDES))}/`,
  },
  binance: {
    title: "Binance",
    buildUrl: (quote) => `https://www.binance.com/en/trade/${encodeURIComponent(quote.label.toUpperCase())}_USDT`,
  },
  tradingview: {
    title: "TradingView",
    buildUrl: (quote) => `https://www.tradingview.com/symbols/${encodeURIComponent(quote.label.toUpperCase())}USD/`,
  },
  "google-finance": {
    title: "Google Finance",
    buildUrl: (quote) =>
      `https://www.google.com/finance/quote/${encodeURIComponent(quote.label.toUpperCase())}-${encodeURIComponent(quote.quoteCurrency.toUpperCase())}`,
  },
  "yahoo-finance": {
    title: "Yahoo Finance",
    buildUrl: (quote) => `https://finance.yahoo.com/quote/${encodeURIComponent(quote.label.toUpperCase())}-USD/`,
  },
  coinbase: {
    title: "Coinbase",
    buildUrl: (quote) =>
      `https://www.coinbase.com/price/${encodeURIComponent(cryptoSlug(quote, COINBASE_SLUG_OVERRIDES))}`,
  },
};

export const FIAT_PROVIDERS: Record<FiatProviderId, ProviderDefinition> = {
  "yahoo-finance": {
    title: "Yahoo Finance",
    buildUrl: (quote) => {
      const from = (quote.from ?? "USD").toUpperCase();
      const to = (quote.to ?? quote.quoteCurrency).toUpperCase();
      return `https://finance.yahoo.com/quote/${encodeURIComponent(`${from}${to}=X`)}/`;
    },
  },
  "google-finance": {
    title: "Google Finance",
    buildUrl: (quote) => {
      const from = (quote.from ?? "USD").toUpperCase();
      const to = (quote.to ?? quote.quoteCurrency).toUpperCase();
      return `https://www.google.com/finance/quote/${encodeURIComponent(from)}-${encodeURIComponent(to)}`;
    },
  },
  tradingview: {
    title: "TradingView",
    buildUrl: (quote) => {
      const from = (quote.from ?? "USD").toUpperCase();
      const to = (quote.to ?? quote.quoteCurrency).toUpperCase();
      return `https://www.tradingview.com/symbols/${encodeURIComponent(`${from}${to}`)}/`;
    },
  },
  wise: {
    title: "Wise",
    buildUrl: (quote) => {
      const from = (quote.from ?? "USD").toLowerCase();
      const to = (quote.to ?? quote.quoteCurrency).toLowerCase();
      return `https://wise.com/us/currency-converter/${encodeURIComponent(from)}-to-${encodeURIComponent(to)}-rate`;
    },
  },
  xe: {
    title: "XE",
    buildUrl: (quote) => {
      const from = (quote.from ?? "USD").toUpperCase();
      const to = (quote.to ?? quote.quoteCurrency).toUpperCase();
      return `https://www.xe.com/currencyconverter/convert/?Amount=1&From=${encodeURIComponent(from)}&To=${encodeURIComponent(to)}`;
    },
  },
};

export const DEFAULT_CRYPTO_PROVIDER: CryptoProviderId = "coingecko";
export const DEFAULT_FIAT_PROVIDER: FiatProviderId = "yahoo-finance";

export const CRYPTO_PROVIDER_ENTRIES = Object.entries(CRYPTO_PROVIDERS) as [CryptoProviderId, ProviderDefinition][];
export const FIAT_PROVIDER_ENTRIES = Object.entries(FIAT_PROVIDERS) as [FiatProviderId, ProviderDefinition][];

export function isCryptoProviderId(id: unknown): id is CryptoProviderId {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(CRYPTO_PROVIDERS, id);
}

export function isFiatProviderId(id: unknown): id is FiatProviderId {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(FIAT_PROVIDERS, id);
}

export function normalizeCryptoProvider(id?: string): CryptoProviderId {
  return isCryptoProviderId(id) ? id : DEFAULT_CRYPTO_PROVIDER;
}

export function normalizeFiatProvider(id?: string): FiatProviderId {
  return isFiatProviderId(id) ? id : DEFAULT_FIAT_PROVIDER;
}

export function resolveDestination(
  quote: RateQuote,
  cryptoProviderId?: string,
  fiatProviderId?: string,
): { title: string; url: string } {
  if (quote.kind === "crypto") {
    const provider = CRYPTO_PROVIDERS[normalizeCryptoProvider(cryptoProviderId)];
    return { title: `Open in ${provider.title}`, url: provider.buildUrl(quote) };
  }

  const provider = FIAT_PROVIDERS[normalizeFiatProvider(fiatProviderId)];
  return { title: `Open in ${provider.title}`, url: provider.buildUrl(quote) };
}
