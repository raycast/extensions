import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import type { Check } from "../api";
import { useWidget } from "../components/widget";
import { responseCharts, selectSites } from "../utils/widget-data";

const MAX_CHART_POINTS = 120;

function sampleChartPoints<T>(points: T[]): T[] {
  if (points.length <= MAX_CHART_POINTS) return points;
  // Keep both ends of the series instead of letting Raycast discard the older readings.
  return Array.from(
    { length: MAX_CHART_POINTS },
    (_, index) => points[Math.round((index * (points.length - 1)) / (MAX_CHART_POINTS - 1))],
  );
}

function monitorStatus(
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
  const text = value < 1 ? "<1 ms" : `${value} ms`;
  if (threshold && value > threshold) {
    return { color: Color.Orange, text, tooltip: `Up, above the ${threshold} ms threshold` };
  }
  return { color: Color.Green, text, tooltip: "Up" };
}

export default function ResponseTimes() {
  const [compact, setCompact] = useCachedState("response-times:compact", false);
  const { result, isLoading, failure, actions } = useWidget(
    "response-times",
    async (sites, settings, signal, token) => {
      setCompact(settings.compact ?? false);
      if (!settings.sites.length && !settings.tags.length) return null;
      const hours = settings.compact ? "1" : settings.hours;
      return responseCharts(selectSites(sites, settings), hours, signal, token);
    },
  );
  const empty = (
    <Widget.EmptyState
      title={failure?.title ?? (result ? "No matching monitors" : "Choose monitors")}
      subtitle={failure?.subtitle ?? "Select monitors with uptime monitoring"}
    />
  );
  const items = result?.charts.map((chart) => {
    const value = chart.points.reduce<number | null>((latest, point) => point.value ?? latest, null);
    const { color, text, tooltip } = monitorStatus(chart.uptime, value, chart.threshold);
    const icon = { source: Icon.CircleFilled, tintColor: color };
    const reading = { text: { value: text, color }, tooltip };
    const props = {
      id: chart.id,
      title: chart.title,
      actions: (
        <ActionPanel>
          <Action.OpenInBrowser title="Open Uptime Report" url={chart.url} />
        </ActionPanel>
      ),
    };
    if (compact) {
      return <Widget.List.Item key={chart.id} {...props} icon={icon} accessories={[reading]} />;
    }
    return (
      <Widget.Charts.Item
        key={chart.id}
        {...props}
        points={sampleChartPoints(chart.points)}
        start={result.start}
        end={result.end}
        min={0}
        color={color}
        accessories={[{ icon, tooltip }, reading]}
      />
    );
  });
  if (compact) {
    return (
      <Widget.List layout={Widget.List.Layout.Rows} isLoading={isLoading} actions={actions}>
        {empty}
        {items}
      </Widget.List>
    );
  }
  return (
    <Widget.Charts isLoading={isLoading} actions={actions}>
      {empty}
      {items}
    </Widget.Charts>
  );
}
