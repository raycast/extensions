import client from "./client";

interface QuoteResult {
  quoteResponse: QuoteResponse;
}

export interface QuoteResponse {
  result: Quote[];
  error: unknown;
}

export interface Quote {
  symbol?: string;
  currency?: string;
  shortName?: string;
  displayName?: string;
  marketState?: "PRE" | "PREPRE" | "REGULAR" | "POST" | "POSTPOST" | "CLOSED";
  typeDisp?: string;
  regularMarketPrice?: number;
  regularMarketPreviousClose?: number;
  regularMarketOpen?: number;
  regularMarketChange?: number;
  regularMarketChangePercent?: number;
  preMarketPrice?: number;
  preMarketPreviousClose?: number;
  preMarketOpen?: number;
  preMarketChange?: number;
  preMarketChangePercent?: number;
  postMarketPrice?: number;
  postMarketPreviousClose?: number;
  postMarketOpen?: number;
  postMarketChange?: number;
  postMarketChangePercent?: number;
  marketCap?: number;
  fullExchangeName?: string;
  exchange?: string;
}

export async function quote(symbols: string[], abortSignal: AbortSignal): Promise<QuoteResponse> {
  console.log("yahoo-finance: fetching quote(s) for", symbols.join(","));
  return (await client.get<QuoteResult>("/v7/finance/quote", { symbols: symbols.join(",") }, abortSignal))
    .quoteResponse;
}

export interface PriceInfo {
  /** The trading session the price comes from, which can differ from the quote's market state. */
  session: "pre" | "regular" | "post";
  price?: number;
  change?: number;
  changePercent?: number;
}

export function currentPriceInfo(quote: Quote): PriceInfo {
  const regular: PriceInfo = {
    session: "regular",
    price: quote.regularMarketPrice,
    change: quote.regularMarketChange,
    changePercent: quote.regularMarketChangePercent,
  };

  switch (quote.marketState) {
    case "POST":
    case "POSTPOST": {
      // Yahoo's postMarketChange is relative to today's close, so compute the full day's change instead.
      const price = quote.postMarketPrice;
      const previousClose = quote.regularMarketPreviousClose;
      if (price == null || !previousClose) {
        return regular;
      }
      const change = price - previousClose;
      return { session: "post", price, change, changePercent: (change / previousClose) * 100 };
    }
    case "PRE":
    case "PREPRE":
      // Before the open, preMarketChange is already relative to the most recent close.
      if (quote.preMarketPrice == null) {
        return regular;
      }
      return {
        session: "pre",
        price: quote.preMarketPrice,
        change: quote.preMarketChange,
        changePercent: quote.preMarketChangePercent,
      };
    default:
      return regular;
  }
}
