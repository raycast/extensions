import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useMemo, useState } from "react";
import {
  JARBIRD_BASE_URL,
  JARBIRD_PRICING_URL,
  JARBIRD_SAFETY_URL,
  JARBIRD_SIGHTINGS_URL,
  ModelSpreadRow,
  RawSightingsResponse,
  formatPerMillion,
  formatSpreadPct,
  parseSightingsPayload,
} from "./sightings";

type FilterMode = "all" | "discounted" | "anthropic" | "openai" | "google";

function buildDetailMarkdown(row: ModelSpreadRow, pricesAsOf: string): string {
  const lines = [
    `## ${row.name}`,
    `\`${row.id}\``,
    "",
    row.hasDiscount
      ? `**Jarbird Spot (${row.bestBird}):** ${formatPerMillion(row.spotIn)} / ${formatPerMillion(row.spotOut)} per 1M tokens (${formatSpreadPct(row.discountVsListPct)} vs. OpenRouter list)`
      : `**List-Capped Route:** No below-list admitted relay right now — billed at OpenRouter list price (0% beta markup).`,
  ];
  if (row.batchIn !== null && row.batchOut !== null && row.discountVsBatchPct !== null) {
    lines.push(
      "",
      `**vs. OpenRouter 24h \`:batch\`:** ${formatPerMillion(row.batchIn)} / ${formatPerMillion(row.batchOut)} (${formatSpreadPct(row.discountVsBatchPct)})`,
    );
  }
  lines.push(
    "",
    `> Ordinary discount relays can observe prompts. Pass \`{"provider": {"zdr": true}}\` for private/PII traffic. Failover applies before streaming starts.`,
  );
  if (pricesAsOf) {
    lines.push("", `_Feed updated: ${pricesAsOf}_`);
  }
  return lines.join("\n");
}

export default function Command() {
  const [filter, setFilter] = useState<FilterMode>("all");

  const { data, isLoading, error, revalidate } = useFetch<RawSightingsResponse>(JARBIRD_SIGHTINGS_URL, {
    headers: { Accept: "application/json" },
    keepPreviousData: true,
  });

  const parsed = useMemo(() => (data ? parseSightingsPayload(data) : null), [data]);

  const filteredRows = useMemo(() => {
    const rows = parsed?.rows ?? [];
    switch (filter) {
      case "discounted":
        return rows.filter((r) => r.hasDiscount);
      case "anthropic":
      case "openai":
      case "google":
        return rows.filter((r) => r.vendor === filter);
      default:
        return rows;
    }
  }, [parsed, filter]);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Search models (e.g. opus-5.6, sonnet-5.6, gpt-6.3, gemini)..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Models" value={filter} onChange={(val) => setFilter(val as FilterMode)}>
          <List.Dropdown.Item title="All Synchronous Models" value="all" />
          <List.Dropdown.Item title="Discounted Routes Only" value="discounted" />
          <List.Dropdown.Item title="Anthropic (Claude)" value="anthropic" />
          <List.Dropdown.Item title="OpenAI (GPT)" value="openai" />
          <List.Dropdown.Item title="Google (Gemini)" value="google" />
        </List.Dropdown>
      }
    >
      {error && !parsed ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load Live Sightings"
          description={error.message || "Check your internet connection and retry."}
          actions={
            <ActionPanel>
              <Action title="Retry Live Fetch" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action.OpenInBrowser title="Open Jarbird Pricing" url={JARBIRD_PRICING_URL} />
            </ActionPanel>
          }
        />
      ) : (
        filteredRows.map((row) => (
          <List.Item
            key={row.id}
            title={row.id}
            subtitle={
              row.hasDiscount ? `${formatPerMillion(row.spotIn)} / ${formatPerMillion(row.spotOut)}` : "List-capped"
            }
            accessories={[
              {
                tag: {
                  value: row.hasDiscount ? formatSpreadPct(row.discountVsListPct) : "0.0%",
                  color: row.hasDiscount ? Color.Green : Color.SecondaryText,
                },
              },
            ]}
            detail={
              <List.Item.Detail
                markdown={buildDetailMarkdown(row, parsed?.pricesAsOf ?? "")}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Model ID" text={row.id} />
                    <List.Item.Detail.Metadata.Label
                      title="Jarbird Spot (In / Out)"
                      text={`${formatPerMillion(row.spotIn)} / ${formatPerMillion(row.spotOut)} per 1M`}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="OpenRouter List (In / Out)"
                      text={`${formatPerMillion(row.listIn)} / ${formatPerMillion(row.listOut)} per 1M`}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Spread vs. List"
                      text={row.hasDiscount ? formatSpreadPct(row.discountVsListPct) : "0.0% (list-capped)"}
                    />
                    {row.batchIn !== null && row.batchOut !== null && (
                      <List.Item.Detail.Metadata.Label
                        title="OpenRouter 24h :batch"
                        text={`${formatPerMillion(row.batchIn)} / ${formatPerMillion(row.batchOut)} (${formatSpreadPct(row.discountVsBatchPct)})`}
                      />
                    )}
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label
                      title="Cache Read (JB vs. OR)"
                      text={`${formatPerMillion(row.spotCacheRead)} vs. ${formatPerMillion(row.listCacheRead)}`}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Cache Write (JB vs. OR)"
                      text={`${formatPerMillion(row.spotCacheWrite)} vs. ${formatPerMillion(row.listCacheWrite)}`}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Best Admitted Bird"
                      text={row.bestBird ? `${row.bestBird} (admitted)` : "None below list"}
                    />
                    <List.Item.Detail.Metadata.Label title="Beta Markup" text={`${parsed?.markupRate ?? 0}%`} />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Base URL" content={JARBIRD_BASE_URL} />
                <Action.CopyToClipboard
                  title="Copy Model ID"
                  content={row.id}
                  shortcut={{
                    macOS: { modifiers: ["cmd"], key: "c" },
                    Windows: { modifiers: ["ctrl"], key: "c" },
                  }}
                />
                <Action.OpenInBrowser title="Open Jarbird Pricing" url={JARBIRD_PRICING_URL} />
                <Action.OpenInBrowser
                  title="Open Model Docs"
                  url={`https://jarbird.com/docs/models/${row.id}/`}
                  shortcut={Keyboard.Shortcut.Common.Open}
                />
                <Action.OpenInBrowser title="Open Safety & ZDR Docs" url={JARBIRD_SAFETY_URL} />
                <Action
                  title="Refresh Live Sightings"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
