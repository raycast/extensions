import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { startOfDay, subDays } from "date-fns";
import { useEffect } from "react";
import { Block } from "../types/usage-types";
import { formatCost, formatTokens } from "../utils/data-formatter";
import { getHourlyBlocks, getReportRefreshInterval } from "../utils/usage-report";

// about 40 points per chart, which still reads at a few hundred pixels wide
const BUCKET_HOURS = { "7": 4, "14": 8, "30": 12, "90": 48 } as const;
const HOUR = 3_600_000;

const periodStart = (period: number) => startOfDay(subDays(new Date(), period - 1)).getTime();

// a widget run fails after 30 s, and the cli itself is allowed 120 s
const loadBlocks = (period: number) =>
  Promise.race([
    getHourlyBlocks(new Date(periodStart(period))),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("ccusage took longer than 25 s")), 25_000)),
  ]);

// ccusage's totalTokens includes cache tokens, so input, output and cache add up to it
const charts: {
  title: string;
  formatValue: (value: number) => string;
  color: Color;
  value: (block: Block) => number;
}[] = [
  { title: "Total Tokens", formatValue: formatTokens, color: Color.Orange, value: (block) => block.totalTokens },
  { title: "Cost", formatValue: formatCost, color: Color.Green, value: (block) => block.costUSD },
  {
    title: "Input Tokens",
    formatValue: formatTokens,
    color: Color.Blue,
    value: (block) => block.tokenCounts?.inputTokens ?? 0,
  },
  {
    title: "Output Tokens",
    formatValue: formatTokens,
    color: Color.Purple,
    value: (block) => block.tokenCounts?.outputTokens ?? 0,
  },
  {
    title: "Cache Tokens",
    formatValue: formatTokens,
    color: Color.Yellow,
    value: (block) =>
      (block.tokenCounts?.cacheCreationInputTokens ?? 0) + (block.tokenCounts?.cacheReadInputTokens ?? 0),
  },
];

export default function TokenUsage() {
  const periodPref = getPreferenceValues<Preferences.Widgets.TokenUsage>().period;
  const period = Number(periodPref);
  const { data, isLoading, error, revalidate } = useCachedPromise(loadBlocks, [period], { onError: () => {} });

  // the manifest interval only refreshes hidden cards
  useEffect(() => {
    const id = setInterval(revalidate, getReportRefreshInterval());
    return () => clearInterval(id);
  }, [revalidate]);

  const start = periodStart(period);
  const bucketMs = BUCKET_HOURS[periodPref] * HOUR;
  const buckets = Array.from({ length: Math.ceil((Date.now() - start) / bucketMs) }, (): Block[] => []);
  for (const block of data ?? []) {
    buckets[Math.floor((Date.parse(block.startTime) - start) / bucketMs)]?.push(block);
  }
  // start the line at the first bucket with usage, so a short history isn't padded with zeros
  const first = buckets.findIndex((bucket) => bucket.length > 0);
  const shown = first < 0 ? [] : buckets.slice(first);

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Claude Usage"
            icon={Icon.BarChart}
            onAction={() => launchCommand({ name: "ccusage", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {shown.length > 0 &&
        charts.map(({ title, formatValue, color, value }) => {
          const points = shown.map((bucket) => bucket.reduce((sum, block) => sum + value(block), 0));
          const total = points.reduce((sum, point) => sum + point, 0);
          return (
            <Widget.Charts.Item
              key={title}
              title={`${title} · ${period}d`}
              color={color}
              points={points}
              accessories={[{ text: formatValue(total), tooltip: `Total over the last ${period} days` }]}
            />
          );
        })}
      <Widget.EmptyState
        title={error ? "Couldn't load ccusage data" : `No usage in the last ${period} days`}
        subtitle={error?.message}
      />
    </Widget.Charts>
  );
}
