/** Historical metrics are independent of the live store. Background runs only read local totals. */
import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { totalCount, windowDays } from "../lib/statistics.ts";
import { loadStatistics } from "../statistics.ts";
import { showView } from "../widget-support.ts";

/** Plot locally recorded history with no dependency on the live notification stores. */
export default function Activity(): React.JSX.Element {
  const prefs = getPreferenceValues<Preferences.Widgets.NotificationActivity>();
  const { data, error, isLoading, revalidate } = usePromise(
    loadStatistics,
    [],
    { onError: () => {} },
  );
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const len = prefs.historyDays === "30" ? 30 : 7;
  const days =
    data && !error && prefs.statistics !== false ? windowDays(data, len) : [];
  const display = days.some((d) => d.runs > 0);
  /**
   * Construct one series with a zero baseline and an explicit nonzero range for all-zero
   * days.
   */
  function graph(metric: "cleared" | "runs"): React.JSX.Element {
    const points = days.map((d) =>
      metric === "runs" ? d.runs : totalCount(d.counts),
    );
    return (
      <Widget.Charts.Item
        title={`${metric === "runs" ? "Runs" : "Cleared"} · ${len}d`}
        points={points}
        min={0}
        max={Math.max(1, ...points)}
        color={metric === "runs" ? Color.Purple : Color.Blue}
        accessories={[
          {
            text: String(points.reduce((sum, p) => sum + p, 0)),
            tooltip: `Recorded across ${len} days`,
          },
        ]}
      />
    );
  }
  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="View Statistics"
            icon={Icon.BarChart}
            onAction={() => showView("notification-statistics")}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          error
            ? "Statistics unavailable"
            : prefs.statistics === false
              ? "Tracking paused"
              : "No recent clears"
        }
        subtitle={
          error
            ? "Review Notification Statistics"
            : prefs.statistics === false
              ? "Open extension preferences to resume"
              : "New clears will appear here"
        }
      />
      {display && prefs.metric !== "runs" && graph("cleared")}
      {display &&
        (prefs.metric === "runs" || prefs.metric === "both") &&
        graph("runs")}
    </Widget.Charts>
  );
}
