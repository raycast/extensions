import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { callTool, Coin, pct, usd } from "./api";

type Overview = {
  total_market_cap_usd: number;
  volume_24h_usd: number;
  btc_dominance_pct: number;
  eth_dominance_pct: number;
  fear_greed_index: number;
  top_gainers_24h: Coin[];
  top_losers_24h: Coin[];
};

function zone(v: number): string {
  if (v <= 25) return "Extreme fear";
  if (v <= 46) return "Fear";
  if (v <= 54) return "Neutral";
  if (v <= 75) return "Greed";
  return "Extreme greed";
}

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(() => callTool<Overview>("get_market_overview"));
  const row = (c: Coin) => `| ${c.symbol} | ${usd(c.price_usd)} | ${pct(c.change_24h_pct)} |`;
  const md = data
    ? [
        "# Crypto market",
        "",
        "## Top gainers, 24h",
        "| Coin | Price | 24h |",
        "|:--|--:|--:|",
        ...(data.top_gainers_24h || []).map(row),
        "",
        "## Top losers, 24h",
        "| Coin | Price | 24h |",
        "|:--|--:|--:|",
        ...(data.top_losers_24h || []).map(row),
      ].join("\n")
    : error
      ? `# Could not load data\n\n${error.message}\n\nUse the Retry action (Enter) to try again.`
      : "";
  return (
    <Detail
      isLoading={isLoading}
      markdown={md}
      metadata={
        data && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Market cap" text={usd(data.total_market_cap_usd)} />
            <Detail.Metadata.Label title="Volume 24h" text={usd(data.volume_24h_usd)} />
            <Detail.Metadata.Label title="BTC dominance" text={`${data.btc_dominance_pct}%`} />
            <Detail.Metadata.Label title="ETH dominance" text={`${data.eth_dominance_pct}%`} />
            <Detail.Metadata.Label
              title="Fear and Greed"
              text={`${data.fear_greed_index}, ${zone(data.fear_greed_index)}`}
            />
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {error && !data ? <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} /> : null}
          <Action.OpenInBrowser
            title="Open Markets"
            url="https://web3coverage.com/en/charts?utm_source=raycast&utm_medium=addon&utm_campaign=market"
          />
        </ActionPanel>
      }
    />
  );
}
