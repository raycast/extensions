import {
  List,
  ActionPanel,
  Action,
  Icon,
  Clipboard,
  showHUD,
} from "@raycast/api";
import { useState, useEffect, useRef } from "react";

interface Result {
  value: number;
  prices: Record<string, number>;
  expression: string;
}

async function fetchPrice(ticker: string): Promise<number> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=1d&interval=1d`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "stock-calc/1.0" },
  });
  const data = (await resp.json()) as {
    chart: { result: Array<{ meta: { regularMarketPrice: number } }> };
  };
  return data.chart.result[0].meta.regularMarketPrice;
}

function hasTickers(text: string): boolean {
  return /\$[A-Za-z.]+/.test(text);
}

function expandExpr(expr: string): string {
  let e = expr;
  e = e.replace(/(\d)([km])\b/gi, (_, num, suffix) => {
    return suffix.toLowerCase() === "k" ? `${num}*1000` : `${num}*1000000`;
  });
  e = e.replace(/([\d.]+)%/g, "($1/100)");
  return e;
}

function evaluate(expr: string): number {
  const expanded = expandExpr(expr);
  const sanitized = expanded.replace(/[^0-9.+\-*/() ]/g, "");
  return new Function(`return (${sanitized})`)() as number;
}

function useStockCalc(query: string) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!query.trim() || !hasTickers(query)) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const tickers = [
          ...new Set(
            query
              .match(/\$([A-Za-z.]+)/g)
              ?.map((t) => t.slice(1).toUpperCase()) ?? [],
          ),
        ];
        const prices: Record<string, number> = {};

        await Promise.all(
          tickers.map(async (t) => {
            prices[t] = await fetchPrice(t);
          }),
        );

        let calcExpr = query;
        for (const t of tickers) {
          calcExpr = calcExpr.replace(
            new RegExp(`\\$${t}`, "gi"),
            String(prices[t]),
          );
        }

        const value = evaluate(calcExpr);
        setResult({ value, prices, expression: calcExpr });
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Calculation failed");
        setResult(null);
      } finally {
        setLoading(false);
      }
    }, 400);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  return { result, error, loading };
}

function formatUSD(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export default function Command() {
  const [query, setQuery] = useState("");
  const { result, error, loading } = useStockCalc(query);

  return (
    <List
      searchBarPlaceholder="e.g. 100*$amzn, $aapl-$goog, ($tsla+$msft)/2"
      onSearchTextChange={setQuery}
      isLoading={loading}
      throttle
    >
      {error && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Error"
          description={error}
        />
      )}

      {!query.trim() && (
        <List.EmptyView
          icon={Icon.Calculator}
          title="Stock Calculator"
          description="Type an expression with $TICKER symbols"
        />
      )}

      {query.trim() && !hasTickers(query) && (
        <List.EmptyView
          icon={Icon.QuestionMark}
          title="No tickers found"
          description="Use $TICKER syntax, e.g. 567*$AMZN"
        />
      )}

      {result && (
        <>
          <List.Item
            icon={Icon.Calculator}
            title={formatUSD(result.value)}
            subtitle={query}
            actions={
              <ActionPanel>
                <Action
                  title="Copy Result"
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    await Clipboard.copy(formatUSD(result.value));
                    await showHUD("Copied!");
                  }}
                />
                <Action
                  title="Copy Number"
                  icon={Icon.Clipboard}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                  onAction={async () => {
                    await Clipboard.copy(String(result.value.toFixed(2)));
                    await showHUD("Copied!");
                  }}
                />
              </ActionPanel>
            }
          />
          {Object.entries(result.prices).map(([ticker, price]) => (
            <List.Item
              key={ticker}
              icon={Icon.LineChart}
              title={`$${ticker}`}
              subtitle={formatUSD(price)}
              actions={
                <ActionPanel>
                  <Action
                    title="Copy Price"
                    icon={Icon.Clipboard}
                    onAction={async () => {
                      await Clipboard.copy(formatUSD(price));
                      await showHUD("Copied!");
                    }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </>
      )}
    </List>
  );
}
