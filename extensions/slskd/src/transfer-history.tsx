import { Action, ActionPanel, Detail, Icon, Keyboard, environment } from "@raycast/api";
import { useCachedPromise, useLocalStorage } from "@raycast/utils";
import { useMemo } from "react";
import { getTransferHistogram, getTransferSummary, showError, webUiUrl } from "./api/client";
import { renderHistorySvg, svgDataUri } from "./lib/chart";
import { formatBytes, formatCount, formatRatio } from "./lib/format";
import {
  DEFAULT_METRIC,
  DEFAULT_RANGE,
  METRICS,
  RANGES,
  buildChartData,
  computeStats,
  getMetric,
  getRange,
  rangeBounds,
} from "./lib/history";

async function fetchHistory(rangeId: string) {
  const range = getRange(rangeId);
  const { start, end } = rangeBounds(range);
  const [summary, histogram] = await Promise.all([
    getTransferSummary(start, end),
    getTransferHistogram(start, end, range.buckets),
  ]);
  return { summary, histogram };
}

export default function Command() {
  const range = useLocalStorage<string>("history-range", DEFAULT_RANGE);
  const metric = useLocalStorage<string>("history-metric", DEFAULT_METRIC);
  const selectedRange = getRange(range.value);
  const selectedMetric = getMetric(metric.value);

  const { data, isLoading, revalidate } = useCachedPromise(fetchHistory, [selectedRange.id], {
    execute: !range.isLoading,
    keepPreviousData: true,
    onError: (error) => showError(error, "Couldn't load transfer history"),
  });

  const stats = useMemo(() => (data ? computeStats(data.summary) : undefined), [data]);

  const markdown = useMemo(() => {
    if (!data || !stats) return "";
    const chart = buildChartData(data.histogram, selectedMetric);
    // "All Time" has no fixed length; let the chart derive its span from the data.
    const spanMs = selectedRange.days === undefined ? undefined : selectedRange.days * 86_400_000;
    const svg = renderHistorySvg({ stats, chart, appearance: environment.appearance, spanMs });
    return `![Transfer history chart showing ${selectedMetric.title.toLowerCase()} over ${selectedRange.title.toLowerCase()}](${svgDataUri(svg)})`;
  }, [data, stats, selectedMetric, selectedRange]);

  const summaryText = stats
    ? `slskd, last ${selectedRange.title.toLowerCase()}: ↓ ${formatBytes(stats.downloadedBytes)} (${formatCount(stats.downloadedFiles)} files) · ↑ ${formatBytes(stats.uploadedBytes)} (${formatCount(stats.uploadedFiles)} files) · share ratio ${formatRatio(stats.shareRatio)} · ${formatCount(stats.distinctPeers)} distinct peers`
    : "";

  return (
    <Detail
      isLoading={isLoading || range.isLoading || metric.isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <ActionPanel.Submenu
              title="Change Time Range…"
              icon={Icon.Calendar}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
            >
              {RANGES.map((option) => (
                <Action
                  key={option.id}
                  title={option.title}
                  icon={option.id === selectedRange.id ? Icon.CheckCircle : Icon.Circle}
                  onAction={() => range.setValue(option.id)}
                />
              ))}
            </ActionPanel.Submenu>
            <ActionPanel.Submenu
              title="Change Metric…"
              icon={Icon.LineChart}
              shortcut={{ modifiers: ["cmd"], key: "m" }}
            >
              {METRICS.map((option) => (
                <Action
                  key={option.id}
                  title={option.title}
                  icon={option.id === selectedMetric.id ? Icon.CheckCircle : Icon.Circle}
                  onAction={() => metric.setValue(option.id)}
                />
              ))}
            </ActionPanel.Submenu>
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open Web Interface" url={webUiUrl()} />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            {summaryText && (
              <Action.CopyToClipboard
                title="Copy Summary"
                content={summaryText}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
