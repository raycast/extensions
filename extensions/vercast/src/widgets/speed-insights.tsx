import { Color, Icon, Widget } from "@raycast/api";
import { formatMetric, loadSpeedInsights, rating } from "../speed-insights/api";
import { useProjectWidget, WidgetActions } from "../project-insights/widget";
export default function SpeedInsightsWidget() {
  const { result, selection, message, isLoading, revalidate } = useProjectWidget("speed-insights", loadSpeedInsights);
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={<WidgetActions feature="speed-insights" selection={selection} refresh={revalidate} />}
    >
      <Widget.EmptyState
        title={message ? "Speed Insights unavailable" : "Choose a Speed Insights Project"}
        subtitle={message ?? "Open the command to select a project and time range"}
      />
      {result?.metrics.map((metric) => {
        const status = metric.error ? "Unavailable" : rating(metric);
        const color =
          status === "Good"
            ? Color.Green
            : status === "Poor"
              ? Color.Red
              : status === "Needs Improvement"
                ? Color.Orange
                : Color.SecondaryText;
        return (
          <Widget.List.Item
            key={metric.id}
            id={metric.id}
            title={metric.name}
            subtitle={status}
            icon={{ source: Icon.Gauge, tintColor: color }}
            accessories={[
              {
                text: { value: formatMetric(metric), color },
                tooltip:
                  metric.error ??
                  `${selection?.projectName} · ${selection?.period} · p75 · Production · ${metric.label}`,
              },
            ]}
          />
        );
      })}
    </Widget.List>
  );
}
