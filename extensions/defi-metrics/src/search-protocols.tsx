import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { formatChange, formatUsd, getProtocols, protocolPageUrl, Protocol, clearCache } from "./api";
import ProtocolDetail from "./protocol-detail";

type Filter = "all" | "gainers" | "losers";

function changeColor(value: number | null): Color {
  if (value === null) return Color.SecondaryText;
  if (value > 0) return Color.Green;
  if (value < 0) return Color.Red;
  return Color.SecondaryText;
}

export default function SearchProtocols() {
  const { data, isLoading, error, revalidate } = usePromise(getProtocols, []);
  const [filter, setFilter] = useState<Filter>("all");

  const protocols = data?.protocols ?? [];

  const visible = useMemo(() => {
    if (filter === "gainers") return protocols.filter((p) => (p.change7d ?? 0) > 0);
    if (filter === "losers") return protocols.filter((p) => (p.change7d ?? 0) < 0);
    return protocols;
  }, [protocols, filter]);

  const updated = data ? new Date(data.fetchedAt).toLocaleTimeString() : undefined;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search protocol, category or chain…"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by 7-day change" storeValue onChange={(value) => setFilter(value as Filter)}>
          <List.Dropdown.Item title="All protocols" value="all" />
          <List.Dropdown.Item title="Gainers (7d)" value="gainers" icon={Icon.ArrowUp} />
          <List.Dropdown.Item title="Losers (7d)" value="losers" icon={Icon.ArrowDown} />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load protocols"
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
        <List.Section title={`${visible.length} protocols`} subtitle={updated ? `updated ${updated}` : undefined}>
          {visible.map((protocol) => (
            <ProtocolItem
              key={protocol.slug}
              protocol={protocol}
              onRefresh={async () => {
                clearCache();
                await revalidate();
              }}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function ProtocolItem({ protocol, onRefresh }: { protocol: Protocol; onRefresh: () => void }) {
  return (
    <List.Item
      title={protocol.name}
      subtitle={protocol.category}
      icon={
        protocol.logo
          ? { source: protocol.logo, fallback: Icon.LineChart }
          : { source: Icon.LineChart, tintColor: changeColor(protocol.change7d) }
      }
      keywords={[protocol.category, ...protocol.chains]}
      accessories={[
        { text: formatUsd(protocol.tvl), tooltip: "Total value locked" },
        {
          tag: { value: formatChange(protocol.change7d), color: changeColor(protocol.change7d) },
          tooltip: "7-day change",
        },
        {
          text:
            protocol.chains.length === 0
              ? "—"
              : `${protocol.chains.length} chain${protocol.chains.length === 1 ? "" : "s"}`,
          tooltip: protocol.chains.slice(0, 10).join(", "),
        },
      ]}
      actions={
        <ActionPanel>
          <Action.Push title="Show Details" icon={Icon.Sidebar} target={<ProtocolDetail protocol={protocol} />} />
          <Action.OpenInBrowser title="Open in DefiLlama" url={protocolPageUrl(protocol.slug)} />
          <Action.CopyToClipboard title="Copy Slug" content={protocol.slug} />
          <Action
            title="Refresh Data"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        </ActionPanel>
      }
    />
  );
}
