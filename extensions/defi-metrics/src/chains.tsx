import { Action, ActionPanel, Detail, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { chainIconUrl, chainPageUrl, formatUsd, getChains, getProtocols, Protocol, clearCache } from "./api";

export default function TopChains() {
  const { data, isLoading, error, revalidate } = usePromise(getChains, []);
  const chains = data?.chains ?? [];
  const total = chains.reduce((sum, chain) => sum + chain.tvl, 0);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search chain…">
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load chains"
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
        <List.Section title={`${chains.length} chains`} subtitle={`total ${formatUsd(total)}`}>
          {chains.map((chain) => {
            const share = total > 0 ? (chain.tvl / total) * 100 : 0;
            return (
              <List.Item
                key={chain.name}
                title={chain.name}
                subtitle={chain.tokenSymbol ?? undefined}
                icon={{ source: chainIconUrl(chain.name), fallback: Icon.Globe }}
                accessories={[
                  { text: formatUsd(chain.tvl), tooltip: "Total value locked" },
                  { tag: `${share.toFixed(1)}%`, tooltip: "Share of all chains" },
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Show Details"
                      icon={Icon.Sidebar}
                      target={
                        <ChainDetail name={chain.name} tvl={chain.tvl} share={share} symbol={chain.tokenSymbol} />
                      }
                    />
                    <Action.OpenInBrowser title="Open in DefiLlama" url={chainPageUrl(chain.name)} />
                    <Action.CopyToClipboard title="Copy Chain Name" content={chain.name} />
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

function ChainDetail({
  name,
  tvl,
  share,
  symbol,
}: {
  name: string;
  tvl: number;
  share: number;
  symbol: string | null;
}) {
  const { data, isLoading } = usePromise(getProtocols, []);
  const protocols: Protocol[] = (data?.protocols ?? []).filter((p) => p.chains.includes(name)).slice(0, 12);

  const markdown = [
    `## ${name}`,
    ``,
    `**${formatUsd(tvl)}** total value locked · ${share.toFixed(1)}% of all DeFi TVL`,
    ``,
    symbol ? `Native token: **${symbol}**` : "",
    protocols.length > 0 ? `### Top protocols active on ${name}` : "",
    protocols.length > 0 ? `*TVL shown is protocol-wide, across every chain it runs on.*` : "",
    protocols.length > 0 ? `| Protocol | TVL (all chains) | Category |` : "",
    protocols.length > 0 ? `| --- | --- | --- |` : "",
    ...protocols.map((p) => `| ${p.name} | ${formatUsd(p.tvl)} | ${p.category} |`),
  ]
    .filter((line) => line !== "")
    .join("\n");

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      navigationTitle={name}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in DefiLlama" url={chainPageUrl(name)} />
          <Action.CopyToClipboard title="Copy Chain Name" content={name} />
          <Action.CopyToClipboard title="Copy Tvl" content={formatUsd(tvl)} />
        </ActionPanel>
      }
    />
  );
}
