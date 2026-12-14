import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import type { Check } from "../api";
import { useWidget } from "../components/widget";
import { responseCharts, selectSites } from "../utils/widget-data";

const MAX_CHART_POINTS = 120;

function sampleChartPoints<T extends { value: number | null }>(points: T[]): T[] {
  if (points.length <= MAX_CHART_POINTS) return points;

  const gapCount = points.reduce(
    (count, point, index) => count + Number(point.value === null && index > 0 && points[index - 1].value !== null),
    0,
  );
  // Reserve room for breaks, then keep each bucket's highest real reading.
  const bucketCount = MAX_CHART_POINTS - Math.min(gapCount, MAX_CHART_POINTS / 2) - 2;
  const lastIndex = points.length - 1;
  const selected = [0];
  for (let bucket = 0; bucket < bucketCount; bucket++) {
    const start = 1 + Math.floor((bucket * (lastIndex - 1)) / bucketCount);
    const end = 1 + Math.floor(((bucket + 1) * (lastIndex - 1)) / bucketCount);
    let peakIndex: number | undefined;
    let peak = -Infinity;
    for (let index = start; index < end; index++) {
      const value = points[index].value;
      if (value !== null && value > peak) {
        peak = value;
        peakIndex = index;
      }
    }
    if (peakIndex !== undefined) selected.push(peakIndex);
  }
  selected.push(lastIndex);

  // Never join two retained readings across a missing interval.
  const result = [points[0]];
  for (let index = 1; index < selected.length; index++) {
    const previous = selected[index - 1];
    const current = selected[index];
    if (points[previous].value !== null && points[current].value !== null) {
      for (let skipped = previous + 1; skipped < current; skipped++) {
        if (points[skipped].value === null) {
          result.push(points[skipped]);
          break;
        }
      }
    }
    result.push(points[current]);
  }
  return result;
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
