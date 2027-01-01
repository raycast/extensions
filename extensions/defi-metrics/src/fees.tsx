import { Action, ActionPanel, Color, Detail, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { feesPageUrl, formatChange, formatUsd, getFeeProtocols, FeeProtocol, clearCache } from "./api";

function changeColor(value: number | null): Color {
  if (value === null) return Color.SecondaryText;
  if (value > 0) return Color.Green;
  if (value < 0) return Color.Red;
  return Color.SecondaryText;
}

export default function ProtocolFees() {
  const { data, isLoading, error, revalidate } = usePromise(getFeeProtocols, []);
  const protocols = data?.protocols ?? [];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search protocol, category…">
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load fees"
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
        <List.Section title={`${protocols.length} protocols`} subtitle="fees, DefiLlama">
          {protocols.map((protocol) => (
            <List.Item
              key={protocol.slug}
              title={protocol.name}
              subtitle={protocol.category}
              keywords={[protocol.category]}
              icon={
                protocol.logo
                  ? { source: protocol.logo, fallback: Icon.Coins }
                  : { source: Icon.Coins, tintColor: changeColor(protocol.change7d) }
              }
              accessories={[
                { text: formatUsd(protocol.fees24h), tooltip: "Fees, last 24h" },
                { text: formatUsd(protocol.fees7d), tooltip: "Fees, last 7d" },
                {
                  tag: { value: formatChange(protocol.change7d), color: changeColor(protocol.change7d) },
                  tooltip: "7-day change",
                },
              ]}
              actions={
                <ActionPanel>
                  <Action.Push title="Show Details" icon={Icon.Sidebar} target={<FeeDetail protocol={protocol} />} />
                  <Action.OpenInBrowser title="Open in DefiLlama" url={feesPageUrl(protocol.slug)} />
                  <Action.CopyToClipboard title="Copy Protocol Slug" content={protocol.slug} />
                  <Action.CopyToClipboard title="Copy 24H Fees" content={formatUsd(protocol.fees24h)} />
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
          ))}
        </List.Section>
      )}
    </List>
  );
}

function FeeDetail({ protocol }: { protocol: FeeProtocol }) {
  const perDay = protocol.fees7d !== null ? protocol.fees7d / 7 : null;
  const markdown = [
    `## ${protocol.name}`,
    ``,
    `**${formatUsd(protocol.fees24h)}** in fees over the last 24 hours · ${protocol.category}`,
    ``,
    ``,
    `| Window | Fees |`,
    `| --- | --- |`,
    `| 24 hours | ${formatUsd(protocol.fees24h)} |`,
    `| 7 days | ${formatUsd(protocol.fees7d)} |`,
    `| Daily average (7d) | ${formatUsd(perDay)} |`,
  ].join("\n");

  return (
    <Detail
      markdown={markdown}
      navigationTitle={protocol.name}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Fees 24h" text={formatUsd(protocol.fees24h)} />
          <Detail.Metadata.Label title="Fees 7d" text={formatUsd(protocol.fees7d)} />
          <Detail.Metadata.TagList title="7-day change">
            <Detail.Metadata.TagList.Item
              text={formatChange(protocol.change7d)}
              color={changeColor(protocol.change7d)}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Category" text={protocol.category} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="DefiLlama" target={feesPageUrl(protocol.slug)} text="fees page" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in DefiLlama" url={feesPageUrl(protocol.slug)} />
          <Action.CopyToClipboard title="Copy Protocol Slug" content={protocol.slug} />
          <Action.CopyToClipboard title="Copy 24H Fees" content={formatUsd(protocol.fees24h)} />
        </ActionPanel>
      }
    />
  );
}
