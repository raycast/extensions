import { useState } from "react";
import { Action, ActionPanel, Icon, List, type LaunchProps, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { InsightViews } from "./components/InsightViews";
import { ranges, type InsightRange, type Dimension } from "./utils/insights";
import { loadSummary } from "./utils/api";

export type InsightContext = { range: InsightRange; dimension?: Dimension };

export default function CodingInsights({ launchContext }: LaunchProps<{ launchContext: InsightContext }>) {
  const [range, setRange] = useState<InsightRange>(
    launchContext && ranges.includes(launchContext.range) ? launchContext.range : "Last 7 Days",
  );
  const dropdown = (
    <List.Dropdown tooltip="Time Range" value={range} onChange={(value) => setRange(value as InsightRange)}>
      {ranges.map((value) => (
        <List.Dropdown.Item key={value} title={value === "Last 30 Days" ? "Last 30 Days (Pro)" : value} value={value} />
      ))}
    </List.Dropdown>
  );
  return <RangeView key={range} range={range} dropdown={dropdown} dimension={launchContext?.dimension} />;
}

function RangeView({ range, dropdown, dimension }: InsightContext & { dropdown: List.Props["searchBarAccessory"] }) {
  const { data, error, isLoading, revalidate } = usePromise(loadSummary, [range], {
    // The empty view shows the error with recovery actions.
    onError: () => undefined,
  });
  const actions = (
    <ActionPanel>
      {error && <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      {error && <Action.OpenInBrowser title="Get Personal Token" url="https://wakatime.com/oauth" />}
    </ActionPanel>
  );
  if (!data || error || !data.cumulative_total.seconds) {
    return (
      <List isLoading={isLoading} searchBarAccessory={dropdown}>
        {!isLoading && (
          <List.EmptyView
            icon={error ? Icon.Warning : Icon.BarChart}
            title={error ? "Could Not Load Coding Insights" : "No Activity Recorded"}
            description={error?.message ?? "Choose a different time range to see your charts."}
            actions={actions}
          />
        )}
      </List>
    );
  }
  return (
    <InsightViews
      initialDimension={dimension}
      range={range}
      summary={data}
      dropdown={dropdown}
      refresh={revalidate}
      isLoading={isLoading}
    />
  );
}
