// Data layer for NEPSE live market data, read from public pages:
//   - sharesansar.com/live-trading   NEPSE + sector indices, market status, every traded stock
//   - sharesansar.com/market-summary turnover, traded shares, transactions, market cap
//   - merolagani.com/LatestMarket.aspx top 10 gainers, losers and turnover, with company names
// Both sites answer plain requests (sharesansar's robots.txt allows all crawling).

export const LIVE_TRADING_URL = "https://www.sharesansar.com/live-trading";
const MARKET_SUMMARY_URL = "https://www.sharesansar.com/market-summary";
export const MEROLAGANI_URL = "https://merolagani.com/LatestMarket.aspx";

export type Quote = {
  symbol: string;
  name?: string;
  ltp: number;
  change: number;
  percentChange: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  previousClose: number;
};

export type Index = { name: string; value: number; percentChange: number; turnover: number };

export type Mover = { symbol: string; name: string; ltp: number; percentChange: number; turnover?: number };

export type LiveMarket = {
  isMarketOpen: boolean;
  /** "2026-12-11 15:00:00", Nepal time, as printed by the source. */
  asOf: string;
  nepse: { value: number; change: number; percentChange: number; previousClose: number; turnover: number };
  /** Sector sub-indices (NEPSE itself excluded). */
  indices: Index[];
  summary: { label: string; value: number }[];
  gainers: Mover[];
  losers: Mover[];
  turnoverLeaders: Mover[];
  stocks: Quote[];
};

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
};

async function getHtml(url: string, signal?: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(20_000);
  const res = await fetch(url, { headers: HEADERS, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!res.ok) throw new Error(`${new URL(url).hostname} responded ${res.status}`);
  return res.text();
}

export async function fetchLiveMarket(signal?: AbortSignal): Promise<LiveMarket> {
  const [live, summary, mero] = await Promise.allSettled([
    getHtml(LIVE_TRADING_URL, signal),
    getHtml(MARKET_SUMMARY_URL, signal),
    getHtml(MEROLAGANI_URL, signal),
  ]);
  // Live trading is required; the other two only add detail.
  if (live.status === "rejected") throw live.reason;
  return buildLiveMarket(
    live.value,
    summary.status === "fulfilled" ? summary.value : undefined,
    mero.status === "fulfilled" ? mero.value : undefined,
  );
}

export function buildLiveMarket(liveHtml: string, summaryHtml?: string, meroHtml?: string): LiveMarket {
  const allIndices = parseIndices(liveHtml);
  const nepseRow = allIndices.find((i) => /^nepse\b/i.test(i.name));
  if (!nepseRow) throw new Error("Couldn't read the NEPSE index from sharesansar.com");

  const names = meroHtml ? parseCompanyNames(meroHtml) : new Map<string, string>();
  const stocks = parseStocks(liveHtml).map((s) => ({ ...s, name: names.get(s.symbol) }));
  const tops = meroHtml ? parseTopLists(meroHtml) : undefined;

  const prev = nepseRow.value / (1 + nepseRow.percentChange / 100);
  const byPct = [...stocks].sort((a, b) => b.percentChange - a.percentChange);
  const asMover = (q: Quote): Mover => ({
    symbol: q.symbol,
    name: q.name ?? q.symbol,
    ltp: q.ltp,
    percentChange: q.percentChange,
  });

  return {
    isMarketOpen: /Market\s+Open/i.test(liveHtml),
    asOf: text(liveHtml.match(/id="dDate"[^>]*>([^<]*)</)?.[1] ?? ""),
    nepse: {
      value: nepseRow.value,
      percentChange: nepseRow.percentChange,
      previousClose: prev,
      change: nepseRow.value - prev,
      turnover: nepseRow.turnover,
    },
    indices: allIndices.filter((i) => i !== nepseRow),
    summary: summaryHtml ? parseSummary(summaryHtml) : [],
    // Prefer merolagani's lists; fall back to ranking sharesansar's prices.
    gainers: tops?.gainers.length
      ? tops.gainers
      : byPct
          .filter((s) => s.percentChange > 0)
          .slice(0, 10)
          .map(asMover),
    losers: tops?.losers.length
      ? tops.losers
      : [...byPct]
          .reverse()
          .filter((s) => s.percentChange < 0)
          .slice(0, 10)
          .map(asMover),
    turnoverLeaders: (tops?.turnovers ?? []).map((m) => ({
      ...m,
      percentChange: stocks.find((s) => s.symbol === m.symbol)?.percentChange ?? 0,
    })),
    stocks,
  };
}

// ---------- parsing helpers ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#039": "'", nbsp: " " };

/** Strip tags, decode common entities and collapse whitespace. */
function text(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#?\w+);/g, (m, e) => ENTITIES[e] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

/** "3,401,705,448.91" -> 3401705448.91; "-0.37%" -> -0.37; "4,468,238.45 Millions" -> 4468238450000. */
function num(s: string | undefined): number {
  if (!s) return 0;
  const n = parseFloat(s.replace(/[^0-9.+-]/g, ""));
  if (!Number.isFinite(n)) return 0;
  return /million/i.test(s) ? n * 1e6 : n;
}

function rows(tableHtml: string): string[][] {
  return [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
    [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]),
  );
}

/** sharesansar index cards: <h4>Name</h4> <p class="mu-price">turnover</p> ... mu-value ... mu-percent. */
function parseIndices(html: string): Index[] {
  const re =
    /<h4>([^<]+)<\/h4>\s*<p class="mu-price">([^<]*)<\/p>[\s\S]*?class="mu-value[^"]*"[^>]*>([^<]*)<[\s\S]*?class="mu-percent[^"]*"[^>]*>([^<]*)</g;
  const seen = new Set<string>();
  const out: Index[] = [];
  for (const m of html.matchAll(re)) {
    const name = text(m[1]);
    if (seen.has(name)) continue; // the page repeats the cards in a ticker
    seen.add(name);
    out.push({ name, turnover: num(m[2]), value: num(m[3]), percentChange: num(m[4]) });
  }
  return out;
}

/** sharesansar live table: S.No | Symbol | LTP | Point Change | % Change | Open | High | Low | Volume | Prev. Close */
function parseStocks(html: string): Quote[] {
  const start = html.indexOf('id="headFixed"');
  if (start < 0) return [];
  const table = html.slice(start, html.indexOf("</table>", start));
  return rows(table)
    .filter((c) => c.length >= 10)
    .map((c) => ({
      symbol: text(c[1]),
      ltp: num(text(c[2])),
      change: num(text(c[3])),
      percentChange: num(text(c[4])),
      open: num(text(c[5])),
      high: num(text(c[6])),
      low: num(text(c[7])),
      volume: num(text(c[8])),
      previousClose: num(text(c[9])),
    }))
    .filter((q) => q.symbol);
}

function parseSummary(html: string): { label: string; value: number }[] {
  const table = html.match(/<table[\s\S]*?<\/table>/)?.[0] ?? "";
  return rows(table)
    .filter((c) => c.length >= 2)
    .map((c) => ({ label: text(c[0]).replace(/\s*\(Rs\.?\)\s*$/, ""), value: num(text(c[1])) }));
}

/** merolagani links carry names: title='ADBL (Agriculture Development Bank Limited)'. */
function parseCompanyNames(html: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of html.matchAll(/title='([A-Z0-9/ ]+?) \(([^']+)\)'/g)) map.set(m[1], text(m[2]));
  return map;
}

/** merolagani top-10 tables, tagged data-live='gainers' | 'losers' | 'turnovers'. */
function parseTopLists(html: string) {
  const table = (kind: string) => html.match(new RegExp(`<table[^>]*data-live='${kind}'[\\s\\S]*?</table>`))?.[0] ?? "";
  const symbolCell = (cell: string) => {
    const m = cell.match(/title='([^']+?) \(([^']+)\)'[^>]*>([^<]+)</);
    return { symbol: text(m?.[3] ?? cell), name: text(m?.[2] ?? cell) };
  };
  // Gainers/losers columns: Symbol | LTP | % Change | High | Low | Open | Qty | Turnover
  const movers = (kind: string): Mover[] =>
    rows(table(kind))
      .filter((c) => c.length >= 8)
      .map((c) => ({
        ...symbolCell(c[0]),
        ltp: num(text(c[1])),
        percentChange: num(text(c[2])),
        turnover: num(text(c[7])),
      }));
  // Turnover columns: Symbol | Turnover | LTP
  const turnovers: Mover[] = rows(table("turnovers"))
    .filter((c) => c.length >= 3)
    .map((c) => ({ ...symbolCell(c[0]), turnover: num(text(c[1])), ltp: num(text(c[2])), percentChange: 0 }));
  return { gainers: movers("gainers"), losers: movers("losers"), turnovers };
}

// ---------- formatting ----------

/** Evenly sample a series down to at most `max` points, always keeping the last one. */
export function downsample<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  const step = (items.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => items[Math.round(i * step)]);
}

/** Nepali units: 12.35 L (lakh), 340.17 Cr (crore), 3.40 Arab, 4.47 Kharab. */
export function formatNpr(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e11) return `${(n / 1e11).toFixed(2)} Kharab`;
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)} Arab`;
  if (abs >= 1e7) return `${(n / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${(n / 1e5).toFixed(2)} L`;
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export const formatPrice = (n: number) =>
  n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatPct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
export const formatChange = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}`;

export const stockUrl = (symbol: string) =>
  `https://merolagani.com/CompanyDetail.aspx?symbol=${encodeURIComponent(symbol)}`;

/** Parses the source's "YYYY-MM-DD HH:mm:ss" Nepal time (UTC+05:45) to epoch ms. */
export function asOfToMs(asOf: string): number {
  const t = Date.parse(`${asOf.trim().replace(" ", "T")}+05:45`);
  return Number.isFinite(t) ? t : Date.now();
}
