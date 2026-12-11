import { Color, Widget } from "@raycast/api";
import { useWidgetSummary } from "../hooks/use-widget-summary";
import { shortTime } from "../utils/charts";
import { activity } from "../utils/insights";

export default function CodingTrend() {
  const { summary, isLoading, actions, emptyState } = useWidgetSummary({ range: "Last 7 Days" }, 15);
  const stats = summary && activity(summary);
  return (
    <Widget.Charts isLoading={isLoading} actions={actions}>
      {emptyState}
      {stats && stats.totalSeconds > 0 && stats.days.length > 0 && (
        <Widget.Charts.Item
          title="Last 7 Days"
          color={Color.Green}
          points={stats.days.map((day) => day.seconds)}
          min={0}
          referenceLine={stats.dailyAverageSeconds}
          accessories={[
            { text: shortTime(stats.totalSeconds), tooltip: "Total coding time" },
            { text: `Avg ${shortTime(stats.dailyAverageSeconds)}`, tooltip: "Daily average including inactive days" },
          ]}
        />
      )}
    </Widget.Charts>
  );
}
