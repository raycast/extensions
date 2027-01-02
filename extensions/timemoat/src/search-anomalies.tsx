import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  AnomalyItem,
  buildAnomalyMarkdownProof,
  fetchAnomalies,
  RADAR_LABELS,
} from "./api";

function getSeverityColor(severity: string): Color {
  switch (severity) {
    case "risk":
      return Color.Red;
    case "drop":
      return Color.Green;
    case "audit":
      return Color.Orange;
    default:
      return Color.SecondaryText;
  }
}

function getSeverityIcon(severity: string): Icon {
  switch (severity) {
    case "risk":
      return Icon.ExclamationMark;
    case "drop":
      return Icon.ArrowDownCircle;
    case "audit":
      return Icon.Shield;
    default:
      return Icon.Dot;
  }
}

function buildDetailMarkdown(item: AnomalyItem): string {
  const windowStr = item.previous_date
    ? `${item.previous_date} -> ${item.date}`
    : item.date;
  return [
    `## ${item.title}`,
    "",
    item.summary,
    "",
    "---",
    "",
    `**Radar:** \`${item.radar}\` (${item.radar_label})`,
    `**Type:** \`${item.kind}\` | **Severity:** \`${item.severity}\` | **Delta:** \`${item.delta_badge}\``,
    `**UTC Window:** \`${windowStr}\``,
    `**SHA-256:** \`${item.sha256}\``,
  ].join("\n");
}

export default function SearchAnomaliesCommand() {
  const [selectedRadar, setSelectedRadar] = useState<string>("all");
  const { data, isLoading, error, revalidate } = usePromise(
    async (radar: string) => fetchAnomalies(radar),
    [selectedRadar],
  );

  const items = data?.items ?? [];

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!error && items.length > 0}
      searchBarPlaceholder="Filter 15 dev & AI supply-chain radars (OpenRouter, Brew, HF, MCP, WP...)"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by Radar"
          value={selectedRadar}
          onChange={setSelectedRadar}
        >
          <List.Dropdown.Item
            title={`All Radars (${data?.total_matched ?? 0})`}
            value="all"
          />
          <List.Dropdown.Section title="Radars">
            {Object.entries(RADAR_LABELS).map(([radarId, label]) => (
              <List.Dropdown.Item key={radarId} title={label} value={radarId} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Failed to Load Anomalies"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => revalidate()}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title="Supply-Chain Anomalies"
          subtitle={
            data
              ? `Showing ${items.length} of ${data.total_matched} · Snapshot ${data.latest_snapshot_utc} UTC`
              : undefined
          }
        >
          {items.map((item) => (
            <List.Item
              key={item.id}
              icon={{
                source: getSeverityIcon(item.severity),
                tintColor: getSeverityColor(item.severity),
              }}
              title={item.title}
              keywords={[
                item.radar,
                item.radar_label,
                item.entity_id,
                item.delta_badge,
                item.severity,
                item.summary,
              ]}
              accessories={[
                {
                  tag: {
                    value: item.delta_badge,
                    color: getSeverityColor(item.severity),
                  },
                },
              ]}
              detail={
                <List.Item.Detail
                  markdown={buildDetailMarkdown(item)}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title="Radar"
                        text={item.radar_label}
                      />
                      <List.Item.Detail.Metadata.TagList title="Signal">
                        <List.Item.Detail.Metadata.TagList.Item
                          text={item.delta_badge}
                          color={getSeverityColor(item.severity)}
                        />
                        <List.Item.Detail.Metadata.TagList.Item
                          text={item.kind}
                          color={Color.Blue}
                        />
                      </List.Item.Detail.Metadata.TagList>
                      <List.Item.Detail.Metadata.Label
                        title="Entity ID"
                        text={item.entity_id}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="UTC Window"
                        text={
                          item.previous_date
                            ? `${item.previous_date} -> ${item.date}`
                            : item.date
                        }
                      />
                      <List.Item.Detail.Metadata.Label
                        title="SHA-256"
                        text={item.sha256}
                      />
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Link
                        title="Official Source"
                        target={item.source_url}
                        text="Open Registry"
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser
                    title="Open Official Source"
                    url={item.source_url}
                  />
                  <Action.CopyToClipboard
                    title="Copy Markdown Proof"
                    content={buildAnomalyMarkdownProof(item)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action.CopyToClipboard
                    title="Copy SHA-256 Digest"
                    content={item.sha256}
                    shortcut={Keyboard.Shortcut.Common.CopyName}
                  />
                  <Action.OpenInBrowser
                    title="Open SupplyRadar"
                    url="https://supplyradar.bearcatty.workers.dev/"
                  />
                  <Action
                    title="Refresh Feed"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => revalidate()}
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
