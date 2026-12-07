import { Action, ActionPanel, Color, Detail, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { clearCache, coinPageUrl, formatChange, formatPrice, formatUsd, getLivePrices, LiveCoin } from "./api";

function changeColor(value: number | null): Color {
  if (value === null) return Color.SecondaryText;
  if (value > 0) return Color.Green;
  if (value < 0) return Color.Red;
  return Color.SecondaryText;
}

export default function LivePrices() {
  // Spot prices: refresh every 20s while the window is open (CoinGecko's free
  // tier tolerates that, and it is the only way to see a price actually move).
  const { data, isLoading, error, revalidate } = usePromise(getLivePrices);

  // @raycast/utils has no refreshInterval in this version, so poll manually.
  useEffect(() => {
    const timer = setInterval(() => {
      void revalidate();
    }, 20_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const coins = data?.coins ?? [];
  const updated = data ? new Date(data.fetchedAt).toLocaleTimeString() : undefined;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search coin, symbol…" throttle>
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load prices"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={async () => {
                  clearCache();
                  await revalidate();
                }}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={`${coins.length} coins`} subtitle={updated ? `updated ${updated} · auto 20s` : undefined}>
          {coins.map((coin) => {
            const color = changeColor(coin.change24h);
            return (
              <List.Item
                key={coin.id}
                title={coin.name}
                subtitle={coin.symbol}
                keywords={[coin.symbol, coin.id]}
                icon={coin.image ? { source: coin.image, fallback: Icon.Coins } : Icon.Coins}
                accessories={[
                  { text: formatPrice(coin.price), tooltip: "Price (USD)" },
                  { tag: { value: formatChange(coin.change24h), color }, tooltip: "24h change" },
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push title="Show Details" icon={Icon.Sidebar} target={<CoinDetail coin={coin} />} />
                    <Action.OpenInBrowser title="Open in CoinGecko" url={coinPageUrl(coin.id)} />
                    <Action.CopyToClipboard title="Copy Price" content={formatPrice(coin.price)} />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={async () => {
                        clearCache();
                        await revalidate();
                      }}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

function CoinDetail({ coin }: { coin: LiveCoin }) {
  const markdown = [
    `## ${coin.name} (${coin.symbol})`,
    ``,
    `# ${formatPrice(coin.price)}`,
    ``,
    `${formatChange(coin.change24h)} over the last 24 hours`,
  ].join("\n");

  return (
    <Detail
      markdown={markdown}
      navigationTitle={`${coin.name} (${coin.symbol})`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Price" text={formatPrice(coin.price)} />
          <Detail.Metadata.TagList title="24h change">
            <Detail.Metadata.TagList.Item text={formatChange(coin.change24h)} color={changeColor(coin.change24h)} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="24h high" text={coin.high24h ? formatPrice(coin.high24h) : "—"} />
          <Detail.Metadata.Label title="24h low" text={coin.low24h ? formatPrice(coin.low24h) : "—"} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Market cap" text={formatUsd(coin.marketCap)} />
          <Detail.Metadata.Label title="24h volume" text={formatUsd(coin.volume24h)} />
          {coin.rank ? <Detail.Metadata.Label title="Rank" text={`#${coin.rank}`} /> : null}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="CoinGecko" target={coinPageUrl(coin.id)} text={coin.id} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in CoinGecko" url={coinPageUrl(coin.id)} />
          <Action.CopyToClipboard title="Copy Price" content={formatPrice(coin.price)} />
          <Action.CopyToClipboard title="Copy Symbol" content={coin.symbol} />
        </ActionPanel>
      }
    />
  );
}
