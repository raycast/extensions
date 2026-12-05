import { Action, ActionPanel, Color, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatChange, formatUsd, getProtocolDetail, protocolPageUrl, Protocol } from "./api";

function changeColor(value: number | null): Color {
  if (value === null) return Color.SecondaryText;
  if (value > 0) return Color.Green;
  if (value < 0) return Color.Red;
  return Color.SecondaryText;
}

export default function ProtocolDetail({ protocol }: { protocol: Protocol }) {
  const { data, isLoading, error, revalidate } = usePromise(getProtocolDetail, [protocol.slug]);

  const chains = data?.chains ?? [];
  const topChains = chains.slice(0, 12);

  const markdown = [
    `## ${protocol.name}`,
    ``,
    `**${formatUsd(data?.tvl ?? protocol.tvl)}** total value locked · ${protocol.category}`,
    ``,
    protocol.chains.length > 0
      ? `Runs on ${protocol.chains.length} chain${protocol.chains.length === 1 ? "" : "s"}.`
      : "",
    ``,
    topChains.length > 0 ? `### TVL by chain` : "",
    topChains.length > 0 ? `| Chain | TVL |` : "",
    topChains.length > 0 ? `| --- | --- |` : "",
    ...topChains.map((chain) => `| ${chain.name} | ${formatUsd(chain.tvl)} |`),
    error ? `\n> Could not load live detail: ${error.message}` : "",
  ]
    .filter((line) => line !== "")
    .join("\n");

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      navigationTitle={protocol.name}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="TVL" text={formatUsd(data?.tvl ?? protocol.tvl)} />
          <Detail.Metadata.TagList title="7-day change">
            <Detail.Metadata.TagList.Item
              text={formatChange(protocol.change7d)}
              color={changeColor(protocol.change7d)}
            />
          </Detail.Metadata.TagList>
          {data?.change30d !== undefined && data?.change30d !== null ? (
            <Detail.Metadata.TagList title="30-day change">
              <Detail.Metadata.TagList.Item text={formatChange(data.change30d)} color={changeColor(data.change30d)} />
            </Detail.Metadata.TagList>
          ) : null}
          {data?.mcap ? <Detail.Metadata.Label title="Market Cap" text={formatUsd(data.mcap)} /> : null}
          <Detail.Metadata.Label title="Category" text={protocol.category} />
          {chains.length > 0 ? (
            <Detail.Metadata.TagList title="Chains">
              {chains.slice(0, 8).map((chain) => (
                <Detail.Metadata.TagList.Item key={chain.name} text={chain.name} />
              ))}
              {chains.length > 8 ? <Detail.Metadata.TagList.Item text={`+${chains.length - 8}`} /> : null}
            </Detail.Metadata.TagList>
          ) : null}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="DefiLlama" target={protocolPageUrl(protocol.slug)} text={protocol.slug} />
          {data?.url ?? protocol.url ? (
            <Detail.Metadata.Link title="Website" target={data?.url ?? protocol.url ?? ""} text="open" />
          ) : null}
          {data?.twitter ?? protocol.twitter ? (
            <Detail.Metadata.Link
              title="Twitter"
              target={`https://twitter.com/${(data?.twitter ?? protocol.twitter ?? "").replace("@", "")}`}
              text={data?.twitter ?? protocol.twitter ?? ""}
            />
          ) : null}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in DefiLlama" url={protocolPageUrl(protocol.slug)} />
          {protocol.url ? <Action.OpenInBrowser title="Open Website" url={protocol.url} /> : null}
          <Action.CopyToClipboard title="Copy Protocol Slug" content={protocol.slug} />
          <Action.CopyToClipboard title="Copy Tvl" content={formatUsd(data?.tvl ?? protocol.tvl)} />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}
