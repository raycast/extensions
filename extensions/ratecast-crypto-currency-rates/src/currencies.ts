import { Color, Icon, Image } from "@raycast/api";
import { CryptoAsset, FiatPairAsset } from "./types";

export interface FiatCurrency {
  code: string;
  name: string;
}

export interface ConversionCurrency {
  code: string;
  name: string;
  kind: "fiat" | "crypto";
}

export const COINGECKO_VS_CURRENCIES = new Set([
  "btc",
  "eth",
  "ltc",
  "bch",
  "bnb",
  "eos",
  "xrp",
  "xlm",
  "link",
  "dot",
  "yfi",
  "sol",
  "usd",
  "aed",
  "ars",
  "aud",
  "bdt",
  "bhd",
  "bmd",
  "brl",
  "cad",
  "chf",
  "clp",
  "cny",
  "czk",
  "dkk",
  "eur",
  "gbp",
  "gel",
  "hkd",
  "huf",
  "idr",
  "ils",
  "inr",
  "jpy",
  "krw",
  "kwd",
  "lkr",
  "mmk",
  "mxn",
  "myr",
  "ngn",
  "nok",
  "nzd",
  "php",
  "pkr",
  "pln",
  "rub",
  "sar",
  "sek",
  "sgd",
  "thb",
  "try",
  "twd",
  "uah",
  "vef",
  "vnd",
  "zar",
  "xdr",
  "xag",
  "xau",
  "bits",
  "sats",
]);

export const QUICK_CONVERSION_CURRENCIES: ConversionCurrency[] = [
  { code: "USD", name: "US Dollar", kind: "fiat" },
  { code: "BRL", name: "Brazilian Real", kind: "fiat" },
  { code: "EUR", name: "Euro", kind: "fiat" },
  { code: "GBP", name: "British Pound", kind: "fiat" },
  { code: "JPY", name: "Japanese Yen", kind: "fiat" },
  { code: "CAD", name: "Canadian Dollar", kind: "fiat" },
  { code: "AUD", name: "Australian Dollar", kind: "fiat" },
  { code: "CHF", name: "Swiss Franc", kind: "fiat" },
  { code: "MXN", name: "Mexican Peso", kind: "fiat" },
  { code: "ARS", name: "Argentine Peso", kind: "fiat" },
  { code: "BTC", name: "Bitcoin", kind: "crypto" },
  { code: "ETH", name: "Ethereum", kind: "crypto" },
  { code: "SATS", name: "Satoshis", kind: "crypto" },
];

export const POPULAR_CRYPTOS: CryptoAsset[] = [
  { kind: "crypto", id: "crypto:bitcoin", coinId: "bitcoin", symbol: "BTC", name: "Bitcoin" },
  { kind: "crypto", id: "crypto:ethereum", coinId: "ethereum", symbol: "ETH", name: "Ethereum" },
  { kind: "crypto", id: "crypto:solana", coinId: "solana", symbol: "SOL", name: "Solana" },
  { kind: "crypto", id: "crypto:ripple", coinId: "ripple", symbol: "XRP", name: "XRP" },
  { kind: "crypto", id: "crypto:binancecoin", coinId: "binancecoin", symbol: "BNB", name: "BNB" },
  { kind: "crypto", id: "crypto:usd-coin", coinId: "usd-coin", symbol: "USDC", name: "USDC" },
  { kind: "crypto", id: "crypto:tether", coinId: "tether", symbol: "USDT", name: "Tether" },
  { kind: "crypto", id: "crypto:cardano", coinId: "cardano", symbol: "ADA", name: "Cardano" },
  { kind: "crypto", id: "crypto:dogecoin", coinId: "dogecoin", symbol: "DOGE", name: "Dogecoin" },
  { kind: "crypto", id: "crypto:tron", coinId: "tron", symbol: "TRX", name: "TRON" },
  { kind: "crypto", id: "crypto:chainlink", coinId: "chainlink", symbol: "LINK", name: "Chainlink" },
  { kind: "crypto", id: "crypto:avalanche-2", coinId: "avalanche-2", symbol: "AVAX", name: "Avalanche" },
  { kind: "crypto", id: "crypto:sui", coinId: "sui", symbol: "SUI", name: "Sui" },
  { kind: "crypto", id: "crypto:litecoin", coinId: "litecoin", symbol: "LTC", name: "Litecoin" },
  { kind: "crypto", id: "crypto:polkadot", coinId: "polkadot", symbol: "DOT", name: "Polkadot" },
  {
    kind: "crypto",
    id: "crypto:the-open-network",
    coinId: "the-open-network",
    symbol: "GRAM",
    name: "Gram (prev. Toncoin)",
  },
];

export const FIAT_CURRENCIES: FiatCurrency[] = [
  { code: "USD", name: "US Dollar" },
  { code: "EUR", name: "Euro" },
  { code: "BRL", name: "Brazilian Real" },
  { code: "GBP", name: "British Pound" },
  { code: "JPY", name: "Japanese Yen" },
  { code: "CAD", name: "Canadian Dollar" },
  { code: "AUD", name: "Australian Dollar" },
  { code: "CHF", name: "Swiss Franc" },
  { code: "CNY", name: "Chinese Yuan" },
  { code: "MXN", name: "Mexican Peso" },
  { code: "ARS", name: "Argentine Peso" },
  { code: "INR", name: "Indian Rupee" },
  { code: "KRW", name: "South Korean Won" },
  { code: "SGD", name: "Singapore Dollar" },
  { code: "HKD", name: "Hong Kong Dollar" },
  { code: "NZD", name: "New Zealand Dollar" },
  { code: "SEK", name: "Swedish Krona" },
  { code: "NOK", name: "Norwegian Krone" },
  { code: "DKK", name: "Danish Krone" },
  { code: "PLN", name: "Polish Zloty" },
  { code: "TRY", name: "Turkish Lira" },
  { code: "ZAR", name: "South African Rand" },
  { code: "CLP", name: "Chilean Peso" },
  { code: "COP", name: "Colombian Peso" },
  { code: "PEN", name: "Peruvian Sol" },
  { code: "UYU", name: "Uruguayan Peso" },
  { code: "PYG", name: "Paraguayan Guarani" },
  { code: "BOB", name: "Bolivian Boliviano" },
  { code: "AED", name: "UAE Dirham" },
  { code: "SAR", name: "Saudi Riyal" },
  { code: "ILS", name: "Israeli New Shekel" },
  { code: "CZK", name: "Czech Koruna" },
  { code: "HUF", name: "Hungarian Forint" },
  { code: "RON", name: "Romanian Leu" },
  { code: "BGN", name: "Bulgarian Lev" },
  { code: "ISK", name: "Icelandic Krona" },
  { code: "UAH", name: "Ukrainian Hryvnia" },
  { code: "RUB", name: "Russian Ruble" },
  { code: "THB", name: "Thai Baht" },
  { code: "IDR", name: "Indonesian Rupiah" },
  { code: "MYR", name: "Malaysian Ringgit" },
  { code: "PHP", name: "Philippine Peso" },
  { code: "VND", name: "Vietnamese Dong" },
  { code: "TWD", name: "New Taiwan Dollar" },
  { code: "PKR", name: "Pakistani Rupee" },
  { code: "BDT", name: "Bangladeshi Taka" },
  { code: "LKR", name: "Sri Lankan Rupee" },
  { code: "NGN", name: "Nigerian Naira" },
  { code: "EGP", name: "Egyptian Pound" },
  { code: "KES", name: "Kenyan Shilling" },
  { code: "MAD", name: "Moroccan Dirham" },
  { code: "GHS", name: "Ghanaian Cedi" },
  { code: "QAR", name: "Qatari Riyal" },
  { code: "KWD", name: "Kuwaiti Dinar" },
  { code: "BHD", name: "Bahraini Dinar" },
  { code: "OMR", name: "Omani Rial" },
  { code: "JOD", name: "Jordanian Dinar" },
  { code: "CRC", name: "Costa Rican Colon" },
  { code: "DOP", name: "Dominican Peso" },
  { code: "GTQ", name: "Guatemalan Quetzal" },
  { code: "HNL", name: "Honduran Lempira" },
  { code: "PAB", name: "Panamanian Balboa" },
  { code: "JMD", name: "Jamaican Dollar" },
  { code: "TTD", name: "Trinidad and Tobago Dollar" },
  { code: "GEL", name: "Georgian Lari" },
  { code: "KZT", name: "Kazakhstani Tenge" },
  { code: "RSD", name: "Serbian Dinar" },
  { code: "XAU", name: "Gold (Troy Ounce)" },
  { code: "XAG", name: "Silver (Troy Ounce)" },
];

const FIAT_BY_CODE = new Map(FIAT_CURRENCIES.map((currency) => [currency.code, currency]));

export const ALL_CONVERSION_CURRENCIES: ConversionCurrency[] = [
  ...FIAT_CURRENCIES.map((currency): ConversionCurrency => ({ ...currency, kind: "fiat" })),
  { code: "BTC", name: "Bitcoin", kind: "crypto" },
  { code: "ETH", name: "Ethereum", kind: "crypto" },
  { code: "SATS", name: "Satoshis", kind: "crypto" },
];

export function makeFiatPair(from: string, to: string): FiatPairAsset {
  const fromCode = from.toUpperCase();
  const toCode = to.toUpperCase();
  const fromName = FIAT_BY_CODE.get(fromCode)?.name ?? fromCode;
  const toName = FIAT_BY_CODE.get(toCode)?.name ?? toCode;
  return {
    kind: "fiat",
    id: `fiat:${fromCode}-${toCode}`,
    from: fromCode,
    to: toCode,
    name: `${fromName} to ${toName}`,
  };
}

export const POPULAR_FIAT_PAIRS: FiatPairAsset[] = [
  makeFiatPair("USD", "BRL"),
  makeFiatPair("EUR", "USD"),
  makeFiatPair("EUR", "BRL"),
  makeFiatPair("GBP", "USD"),
  makeFiatPair("USD", "JPY"),
  makeFiatPair("USD", "CAD"),
  makeFiatPair("USD", "CHF"),
  makeFiatPair("AUD", "USD"),
  makeFiatPair("USD", "MXN"),
  makeFiatPair("USD", "ARS"),
  makeFiatPair("USD", "INR"),
  makeFiatPair("USD", "CNY"),
];

export function searchFiatPairs(query: string, baseCurrency: string): FiatPairAsset[] {
  const normalizedBase = baseCurrency.toUpperCase();
  const trimmed = query.trim().toUpperCase();
  if (!trimmed) {
    return POPULAR_FIAT_PAIRS;
  }

  // Explicit pair syntax: "USD/BRL", "USD BRL", "USD-BRL", "USDBRL"
  const pairMatch = trimmed.match(/^([A-Z]{3})[\s/-]+([A-Z]{3})$/) ?? trimmed.match(/^([A-Z]{3})([A-Z]{3})$/);
  if (pairMatch) {
    const [, first, second] = pairMatch;
    if (first !== second && FIAT_BY_CODE.has(first) && FIAT_BY_CODE.has(second)) {
      return [makeFiatPair(first, second), makeFiatPair(second, first)];
    }
  }

  const lower = query.trim().toLowerCase();
  const matchedCurrencies = FIAT_CURRENCIES.filter(
    (currency) => currency.code.toLowerCase().includes(lower) || currency.name.toLowerCase().includes(lower),
  );

  const pairs: FiatPairAsset[] = [];
  const seen = new Set<string>();
  const addPair = (from: string, to: string) => {
    if (from === to) return;
    const pair = makeFiatPair(from, to);
    if (!seen.has(pair.id)) {
      seen.add(pair.id);
      pairs.push(pair);
    }
  };

  for (const currency of matchedCurrencies.slice(0, 8)) {
    if (currency.code === normalizedBase) {
      const counter = normalizedBase === "USD" ? "BRL" : "USD";
      addPair(currency.code, counter);
      addPair(currency.code, "EUR");
      continue;
    }
    if (normalizedBase === "USD") {
      addPair("USD", currency.code);
      addPair(currency.code, "USD");
    } else {
      addPair(currency.code, normalizedBase);
      addPair(normalizedBase, currency.code);
    }
  }

  return pairs.slice(0, 12);
}

export function formatRate(value: number, currencyCode: string): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);

  let minimumFractionDigits = 2;
  let maximumFractionDigits = 2;
  if (abs >= 10_000) {
    minimumFractionDigits = 0;
    maximumFractionDigits = 0;
  } else if (abs >= 1) {
    minimumFractionDigits = 2;
    maximumFractionDigits = 2;
  } else if (abs >= 0.01) {
    minimumFractionDigits = 2;
    maximumFractionDigits = 4;
  } else if (abs >= 0.0001) {
    minimumFractionDigits = 4;
    maximumFractionDigits = 6;
  } else if (abs > 0) {
    const leadingZeros = Math.max(0, Math.floor(-Math.log10(abs)));
    minimumFractionDigits = Math.min(leadingZeros + 2, 10);
    maximumFractionDigits = Math.min(leadingZeros + 4, 12);
  }

  const code = currencyCode.toUpperCase();
  if (code === "BTC" || code === "ETH") {
    const decimals = abs >= 100 ? 2 : abs >= 1 ? 4 : abs >= 0.0001 ? 6 : Math.min(Math.floor(-Math.log10(abs)) + 4, 10);
    const formatted =
      abs > 0 && abs < 1e-8
        ? value.toExponential(3)
        : new Intl.NumberFormat("en-US", {
            minimumFractionDigits: Math.min(2, decimals),
            maximumFractionDigits: decimals,
          }).format(value);
    return `${formatted} ${code}`;
  }
  if (code === "SATS") {
    const formatted = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: abs > 0 && abs < 1 ? 4 : 0,
    }).format(value);
    return `${formatted} sats`;
  }
  if (code === "JPY" || code === "KRW" || code === "VND" || code === "CLP" || code === "PYG") {
    if (abs >= 10) {
      minimumFractionDigits = 0;
      maximumFractionDigits = 0;
    }
  }

  if (abs > 0 && abs < 1e-10) {
    return `${code} ${value.toExponential(3)}`;
  }

  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits,
      maximumFractionDigits,
    }).format(value);
  } catch {
    const formatted = new Intl.NumberFormat("en-US", {
      minimumFractionDigits,
      maximumFractionDigits,
    }).format(value);
    return `${code} ${formatted}`;
  }
}

export function formatChangePercent(change: number | null): string {
  if (change === null || !Number.isFinite(change)) return "";
  const sign = change > 0 ? "+" : "";
  return `${sign}${change.toFixed(2)}%`;
}

export function movementColor(change: number | null): Color {
  if (change === null || !Number.isFinite(change) || Math.abs(change) < 0.005) {
    return Color.SecondaryText;
  }
  return change > 0 ? Color.Green : Color.Red;
}

export function movementIcon(change: number | null): Image.ImageLike & { tintColor: Color } {
  const color = movementColor(change);
  if (color === Color.Green) {
    return { source: Icon.ArrowUp, tintColor: Color.Green };
  }
  if (color === Color.Red) {
    return { source: Icon.ArrowDown, tintColor: Color.Red };
  }
  return { source: Icon.Minus, tintColor: Color.SecondaryText };
}
