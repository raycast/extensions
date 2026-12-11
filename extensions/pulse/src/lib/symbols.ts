// What a search result points at, and how each source spells it.

export type Market =
  | "us"
  | "hk"
  | "sh"
  | "sz"
  | "jp"
  | "kr"
  | "kq"
  | "tw"
  | "two"
  | "uk"
  | "de"
  | "fr"
  | "nl"
  | "ch"
  | "index"
  | "metal"
  | "fx"
  | "crypto";
export type Language = "en" | "zh-Hans" | "zh-Hant" | "ja" | "ko";
export type Kind = "equity" | "etf" | "index" | "metal" | "fx" | "crypto";

export interface Instrument {
  /** Unique across sources: the Yahoo ticker (`0700.HK`, `^GSPC`) or the Binance pair (`BTC/USDT`). */
  symbol: string;
  market: Market;
  kind: Kind;
  /** The name shown, in the reader's language where the catalog has one. */
  name: string;
  exchange: string | null;
}

export const MARKET_LABELS: Record<Market, string> = {
  us: "US",
  hk: "Hong Kong",
  sh: "Shanghai",
  sz: "Shenzhen",
  jp: "Tokyo",
  kr: "KOSPI",
  kq: "KOSDAQ",
  tw: "Taiwan",
  two: "TPEx",
  uk: "London",
  de: "Xetra",
  fr: "Paris",
  nl: "Amsterdam",
  ch: "SIX Swiss",
  index: "Index",
  metal: "Metals",
  fx: "Forex",
  crypto: "Crypto",
};

/** The currency a market trades in, for list rows whose source leaves it out. */
export const MARKET_CURRENCIES: Partial<Record<Market, string>> = {
  us: "USD",
  hk: "HKD",
  sh: "CNY",
  sz: "CNY",
  jp: "JPY",
  kr: "KRW",
  kq: "KRW",
  tw: "TWD",
  two: "TWD",
  // London quotes some lines in pence and some in pounds or dollars, so only Yahoo can say.
  de: "EUR",
  fr: "EUR",
  nl: "EUR",
  ch: "CHF",
  metal: "USD",
};

/** The search bar's market filter: a family of boards counts as one market. */
export const MARKET_FILTERS: { value: string; title: string; markets: Market[] }[] = [
  { value: "all", title: "All Markets", markets: [] },
  { value: "us", title: "United States", markets: ["us"] },
  { value: "hk", title: "Hong Kong", markets: ["hk"] },
  { value: "cn", title: "China A-Shares", markets: ["sh", "sz"] },
  { value: "jp", title: "Japan", markets: ["jp"] },
  { value: "kr", title: "Korea", markets: ["kr", "kq"] },
  { value: "tw", title: "Taiwan", markets: ["tw", "two"] },
  { value: "eu", title: "Europe", markets: ["uk", "de", "fr", "nl", "ch"] },
  { value: "index", title: "Indices", markets: ["index"] },
  { value: "metal", title: "Precious Metals", markets: ["metal"] },
  { value: "fx", title: "Forex", markets: ["fx"] },
  { value: "crypto", title: "Crypto", markets: ["crypto"] },
];

/** The ticker Yahoo Finance prices a catalog listing under. */
export function yahooSymbol(market: Market, code: string): string {
  switch (market) {
    case "hk":
      return code.padStart(4, "0") + ".HK";
    case "sh":
      return code + ".SS";
    case "sz":
      return code + ".SZ";
    case "jp":
      return code + ".T";
    // The board is part of the address: 035720 is KOSPI, its neighbours may not be.
    case "kr":
      return code + ".KS";
    case "kq":
      return code + ".KQ";
    // Likewise in Taiwan: 6488 trades on TPEx, and `6488.TW` does not price it.
    case "tw":
      return code + ".TW";
    case "two":
      return code + ".TWO";
    case "uk":
      return code + ".L";
    case "de":
      return code + ".DE";
    case "fr":
      return code + ".PA";
    case "nl":
      return code + ".AS";
    case "ch":
      return code + ".SW";
    default:
      return code;
  }
}

export function isCryptoPair(symbol: string): boolean {
  return /^[A-Z0-9]{1,20}\/[A-Z0-9]{1,20}$/.test(symbol);
}

/**
 * The currency an instrument trades in when its source leaves it out, or null when Pulse cannot tell.
 * A ticker typed by hand without a known suffix (`EURUSD=X`, an unsupported exchange) only falls back
 * to the US market, so its currency is left unknown rather than guessed as USD.
 */
export function instrumentCurrency(instrument: Instrument): string | null {
  if (isCryptoPair(instrument.symbol)) return instrument.symbol.split("/")[1];
  if (instrument.kind === "fx") return forexPair(instrument.symbol)?.quote ?? null;
  const typedFallback =
    instrument.market === "us" && instrument.exchange === null && instrument.name === instrument.symbol;
  return typedFallback ? null : (MARKET_CURRENCIES[instrument.market] ?? null);
}

/**
 * A ticker typed by hand, as Yahoo spells it, or null when it cannot be one.
 * `600519.SH` becomes `600519.SS` and `700.HK` becomes `0700.HK`.
 */
export function normalizeTypedSymbol(input: string): string | null {
  let symbol = input.trim().toUpperCase();
  if (isCryptoPair(symbol)) return symbol;
  if (!/^[A-Z0-9^][A-Z0-9.^=-]{0,31}$/.test(symbol)) return null;
  if (/^\d{6}\.SH$/.test(symbol)) symbol = symbol.replace(/\.SH$/, ".SS");
  const hk = /^(\d{1,5})\.HK$/.exec(symbol);
  if (hk) symbol = String(Number(hk[1])).padStart(4, "0") + ".HK";
  return symbol;
}

/** Pulse's own index list, named in every language Pulse speaks. */
export const INDICES: { symbol: string; codes: string[]; names: Record<Language, string> }[] = [
  {
    symbol: "^GSPC",
    codes: ["SPX", "GSPC", "SP500"],
    names: { en: "S&P 500", "zh-Hans": "标普500指数", "zh-Hant": "標普500指數", ja: "S&P 500", ko: "S&P 500" },
  },
  {
    symbol: "^IXIC",
    codes: ["IXIC", "COMP"],
    names: {
      en: "Nasdaq Composite",
      "zh-Hans": "纳斯达克综合指数",
      "zh-Hant": "那斯達克綜合指數",
      ja: "ナスダック総合指数",
      ko: "나스닥 종합지수",
    },
  },
  {
    symbol: "^DJI",
    codes: ["DJI", "DJIA", "DOW"],
    names: {
      en: "Dow Jones Industrial Average",
      "zh-Hans": "道琼斯工业平均指数",
      "zh-Hant": "道瓊工業平均指數",
      ja: "ダウ平均",
      ko: "다우존스 산업평균지수",
    },
  },
  {
    symbol: "^NDX",
    codes: ["NDX", "NASDAQ100"],
    names: {
      en: "Nasdaq 100",
      "zh-Hans": "纳斯达克100指数",
      "zh-Hant": "那斯達克100指數",
      ja: "ナスダック100",
      ko: "나스닥 100",
    },
  },
  {
    symbol: "^VIX",
    codes: ["VIX"],
    names: {
      en: "CBOE Volatility Index",
      "zh-Hans": "CBOE波动率指数",
      "zh-Hant": "CBOE波動率指數",
      ja: "VIX指数",
      ko: "VIX 변동성지수",
    },
  },
  {
    symbol: "^RUI",
    codes: ["RUI"],
    names: {
      en: "Russell 1000",
      "zh-Hans": "罗素1000指数",
      "zh-Hant": "羅素1000指數",
      ja: "ラッセル1000",
      ko: "러셀 1000",
    },
  },
  {
    symbol: "^RUT",
    codes: ["RUT"],
    names: {
      en: "Russell 2000",
      "zh-Hans": "罗素2000指数",
      "zh-Hant": "羅素2000指數",
      ja: "ラッセル2000",
      ko: "러셀 2000",
    },
  },
  {
    symbol: "^HSI",
    codes: ["HSI"],
    names: { en: "Hang Seng Index", "zh-Hans": "恒生指数", "zh-Hant": "恒生指數", ja: "ハンセン指数", ko: "항셍지수" },
  },
  {
    symbol: "^HSTECH",
    codes: ["HSTECH"],
    names: {
      en: "Hang Seng TECH Index",
      "zh-Hans": "恒生科技指数",
      "zh-Hant": "恒生科技指數",
      ja: "ハンセンテック指数",
      ko: "항셍테크지수",
    },
  },
  {
    symbol: "000001.SS",
    codes: ["SSEC", "000001.SS"],
    names: {
      en: "Shanghai Composite",
      "zh-Hans": "上证指数",
      "zh-Hant": "上證指數",
      ja: "上海総合指数",
      ko: "상하이종합지수",
    },
  },
  {
    symbol: "399001.SZ",
    codes: ["399001", "SZI"],
    names: {
      en: "Shenzhen Component Index",
      "zh-Hans": "深证成指",
      "zh-Hant": "深證成指",
      ja: "深セン成分指数",
      ko: "선전성분지수",
    },
  },
  {
    symbol: "399006.SZ",
    codes: ["399006", "CHINEXT"],
    names: {
      en: "ChiNext Index",
      "zh-Hans": "创业板指",
      "zh-Hant": "創業板指",
      ja: "創業板指数",
      ko: "차이넥스트지수",
    },
  },
  {
    symbol: "^N225",
    codes: ["N225", "NIKKEI"],
    names: {
      en: "Nikkei 225",
      "zh-Hans": "日经225指数",
      "zh-Hant": "日經225指數",
      ja: "日経平均株価",
      ko: "닛케이 225",
    },
  },
  {
    symbol: "^KS11",
    codes: ["KS11", "KOSPI"],
    names: {
      en: "KOSPI Composite Index",
      "zh-Hans": "韩国综合指数",
      "zh-Hant": "韓國綜合指數",
      ja: "韓国総合株価指数",
      ko: "코스피",
    },
  },
  {
    symbol: "^TWII",
    codes: ["TWII", "TAIEX"],
    names: {
      en: "TAIEX",
      "zh-Hans": "台湾加权指数",
      "zh-Hant": "台灣加權指數",
      ja: "台湾加権指数",
      ko: "대만 가권지수",
    },
  },
  {
    symbol: "^TWOII",
    codes: ["TWOII", "TPEX"],
    names: {
      en: "TPEx Index",
      "zh-Hans": "台湾柜买指数",
      "zh-Hant": "櫃買指數",
      ja: "台湾店頭指数",
      ko: "대만 장외지수",
    },
  },
  {
    symbol: "^FTSE",
    codes: ["FTSE", "UKX"],
    names: {
      en: "FTSE 100",
      "zh-Hans": "英国富时100指数",
      "zh-Hant": "英國富時100指數",
      ja: "FTSE100指数",
      ko: "영국 FTSE 100 지수",
    },
  },
  {
    symbol: "^GDAXI",
    codes: ["GDAXI", "DAX"],
    names: {
      en: "DAX 40",
      "zh-Hans": "德国DAX指数",
      "zh-Hant": "德國DAX指數",
      ja: "ドイツDAX指数",
      ko: "독일 DAX 지수",
    },
  },
  {
    symbol: "^FCHI",
    codes: ["FCHI", "CAC40", "PX1"],
    names: {
      en: "CAC 40",
      "zh-Hans": "法国CAC40指数",
      "zh-Hant": "法國CAC40指數",
      ja: "フランスCAC40指数",
      ko: "프랑스 CAC 40 지수",
    },
  },
  {
    symbol: "^AEX",
    codes: ["AEX"],
    names: {
      en: "AEX Index",
      "zh-Hans": "荷兰AEX指数",
      "zh-Hant": "荷蘭AEX指數",
      ja: "オランダAEX指数",
      ko: "네덜란드 AEX 지수",
    },
  },
  {
    symbol: "^SSMI",
    codes: ["SSMI", "SMI"],
    names: {
      en: "Swiss Market Index",
      "zh-Hans": "瑞士SMI指数",
      "zh-Hant": "瑞士SMI指數",
      ja: "スイスSMI指数",
      ko: "스위스 SMI 지수",
    },
  },
];

const METAL_CATEGORY = ["贵金属", "貴金属", "metals", "precious metals"];

/**
 * Pulse's metals that Yahoo prices: the COMEX and NYMEX futures, named and aliased as in the Mac app.
 * Spot gold and silver and the Shanghai contracts have no Yahoo quote, so they are left out
 * rather than answered with a future under a spot name.
 */
export const METALS: { symbol: string; codes: string[]; names: Record<Language, string>; aliases: string[] }[] = [
  {
    symbol: "GC=F",
    codes: ["GC", "GCF"],
    names: { en: "COMEX Gold", "zh-Hans": "纽约金", "zh-Hant": "紐約金", ja: "NY金", ko: "COMEX 금" },
    aliases: ["gold", "comex gold", "comex", "黄金", "纽约黄金", "美黄金", "金", "ゴールド", "きん", ...METAL_CATEGORY],
  },
  {
    symbol: "SI=F",
    codes: ["SI", "SIF"],
    names: { en: "COMEX Silver", "zh-Hans": "纽约银", "zh-Hant": "紐約銀", ja: "NY銀", ko: "COMEX 은" },
    aliases: ["silver", "comex silver", "白银", "纽约白银", "美白银", "银", "シルバー", "ぎん", ...METAL_CATEGORY],
  },
  {
    symbol: "PL=F",
    codes: ["PL", "PLF"],
    names: { en: "NYMEX Platinum", "zh-Hans": "纽约铂金", "zh-Hant": "紐約鉑金", ja: "NYプラチナ", ko: "NYMEX 백금" },
    aliases: ["platinum", "nymex platinum", "铂金", "白金", "プラチナ", "はっきん", ...METAL_CATEGORY],
  },
  {
    symbol: "PA=F",
    codes: ["PA", "PAF"],
    names: {
      en: "NYMEX Palladium",
      "zh-Hans": "纽约钯金",
      "zh-Hant": "紐約鈀金",
      ja: "NYパラジウム",
      ko: "NYMEX 팔라듐",
    },
    aliases: ["palladium", "nymex palladium", "钯金", "パラジウム", ...METAL_CATEGORY],
  },
];

/** The Mac app's forex list: yuan pairs first, then the majors, then other Asian and emerging-market dollars. */
export const FOREX_PAIRS = [
  "USDCNY",
  "USDCNH",
  "EURCNY",
  "GBPCNY",
  "HKDCNY",
  "CNYJPY",
  "AUDCNY",
  "CADCNY",
  "CHFCNY",
  "SGDCNY",
  "EURCNH",
  "EURUSD",
  "USDJPY",
  "GBPUSD",
  "USDHKD",
  "AUDUSD",
  "USDCAD",
  "USDCHF",
  "NZDUSD",
  "EURJPY",
  "EURGBP",
  "EURCHF",
  "USDKRW",
  "USDTWD",
  "USDSGD",
  "USDTHB",
  "USDINR",
  "USDMXN",
  "USDTRY",
  "USDBRL",
];

/** The category is a search term, the way 贵金属 is for metals. */
export const FOREX_CATEGORY = [
  "外汇",
  "汇率",
  "fx",
  "forex",
  "currency",
  "currencies",
  "exchange rate",
  "為替",
  "환율",
];

// The offshore yuan has no ISO code of its own.
const EXTRA_CURRENCIES = new Set(["CNH"]);
let isoCurrencies: Set<string> | null = null;

export function isCurrencyCode(code: string): boolean {
  if (EXTRA_CURRENCIES.has(code)) return true;
  isoCurrencies ??= new Set(Intl.supportedValuesOf("currency"));
  return isoCurrencies.has(code);
}

/** A pair as typed ("usd/cny", "USDCNY=X", "EUR-USD"), or null when it is not two currencies. */
export function forexPair(raw: string): { base: string; quote: string } | null {
  const text = raw
    .trim()
    .toUpperCase()
    .replace(/=X$/, "")
    .replace(/[\s/_-]/g, "");
  if (!/^[A-Z]{6}$/.test(text)) return null;
  const base = text.slice(0, 3);
  const quote = text.slice(3);
  return base !== quote && isCurrencyCode(base) && isCurrencyCode(quote) ? { base, quote } : null;
}

/** Yahoo's ticker for a pair: `USDCNY=X`. */
export const forexSymbol = (pair: { base: string; quote: string }) => `${pair.base}${pair.quote}=X`;

const LOCALES: Record<Language, string> = { en: "en", "zh-Hans": "zh-Hans", "zh-Hant": "zh-Hant", ja: "ja", ko: "ko" };

/** "US Dollar/Chinese Yuan", "美元/人民币": both currencies named in each language. */
export function forexNames(pair: { base: string; quote: string }): Record<Language, string> {
  const names = {} as Record<Language, string>;
  for (const language of Object.keys(LOCALES) as Language[]) {
    const display = new Intl.DisplayNames([LOCALES[language]], { type: "currency", fallback: "code" });
    names[language] = `${display.of(pair.base) ?? pair.base}/${display.of(pair.quote) ?? pair.quote}`;
  }
  return names;
}

/** Where a person goes to read more about the instrument. */
export function quotePageUrl(symbol: string): string {
  if (isCryptoPair(symbol)) return `https://www.binance.com/en/trade/${symbol.replace("/", "_")}?type=spot`;
  return `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`;
}

// The one Pulse link, tagged with where the click came from.
export const PULSE_FOR_MAC_URL =
  "https://www.pulseticker.app/?utm_source=raycast&utm_medium=extension&utm_content=action";
