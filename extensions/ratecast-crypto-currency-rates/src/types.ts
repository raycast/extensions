export type ChartRange = "24h" | "7d";

export interface CryptoAsset {
  kind: "crypto";
  id: string;
  coinId: string;
  symbol: string;
  name: string;
  yahooSymbol?: string;
}

export interface FiatPairAsset {
  kind: "fiat";
  id: string;
  from: string;
  to: string;
  name: string;
}

export type WatchlistAsset = CryptoAsset | FiatPairAsset;

export interface RateQuote {
  id: string;
  kind: "crypto" | "fiat";
  label: string;
  name: string;
  coinId?: string;
  from?: string;
  to?: string;
  price: number;
  formattedPrice: string;
  changePercent24h: number | null;
  formattedChange24h: string;
  chartChangePercent: number | null;
  formattedChartChange: string;
  quoteCurrency: string;
  points: number[];
  unavailable?: boolean;
}
