import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import type { Check } from "../api";
import { useWidget } from "../components/widget";
import { responseCharts, selectSites } from "../utils/widget-data";

function chartStatus(
  uptime: Check["latest_run_result"] | undefined,
  value: number | null | undefined,
  threshold?: number,
) {
  if (uptime === "failed") return { color: Color.Red, text: "Down", tooltip: "Down" };
  if (uptime !== "succeeded" && uptime !== "warning") {
    const text = uptime === "pending" ? "Pending" : "Unknown";
    return { color: Color.SecondaryText, text, tooltip: `Uptime: ${text}` };
  }
  if (value == null) return { color: Color.Green, text: "Up", tooltip: "Up, no response time available" };
  const text = `${value} ms`;
  if (threshold && value > threshold) {
    return { color: Color.Orange, text, tooltip: `Up, above the ${threshold} ms threshold` };
  }
  return { color: Color.Green, text, tooltip: "Up" };
}

export default function ResponseTimes() {
  const { result, isLoading, failure, actions } = useWidget(
    "response-times",
    async (sites, settings, signal, token) => {
      if (!settings.sites.length && !settings.tags.length) return null;
      return responseCharts(selectSites(sites, settings), settings.hours, signal, token);
    },
  );
  return (
    <Widget.Charts isLoading={isLoading} actions={actions}>
      <Widget.EmptyState
        title={failure?.title ?? (result ? "No matching sites" : "Choose sites")}
        subtitle={failure?.subtitle ?? "Select sites with uptime monitoring"}
      />
      {result?.charts.map((chart) => {
        const value = chart.points[chart.points.length - 1]?.value;
        const { color, text, tooltip } = chartStatus(chart.uptime, value, chart.threshold);
        return (
          <Widget.Charts.Item
            key={chart.id}
            id={chart.id}
            title={chart.title}
            points={chart.points}
            start={result.start}
            end={result.end}
            min={0}
            color={color}
            accessories={[
              { icon: { source: Icon.CircleFilled, tintColor: color }, tooltip },
              { text: `${result.hours}h` },
              { text: { value: text, color }, tooltip },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Uptime Report" url={chart.url} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Charts>
  );
}
