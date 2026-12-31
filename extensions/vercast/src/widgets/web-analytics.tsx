import { Color, Widget } from "@raycast/api";
import { loadAnalytics, percentageChange } from "../analytics/api";
import { useProjectWidget, WidgetActions } from "../project-insights/widget";
export default function WebAnalyticsWidget() {
  const { result, selection, message, isLoading, revalidate } = useProjectWidget("web-analytics", loadAnalytics);
  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={<WidgetActions feature="web-analytics" selection={selection} refresh={revalidate} />}
    >
      <Widget.EmptyState
        title={message ? "Web Analytics unavailable" : "Choose an Analytics Project"}
        subtitle={message ?? "Open the command to choose a project and time range"}
      />
      {result &&
        selection &&
        (
          [
            ["visitors", "Visitors", Color.Blue],
            ["pageviews", "Page Views", Color.Purple],
          ] as const
        ).map(([key, title, color]) => (
          <Widget.Charts.Item
            key={key}
            id={key}
            title={`${result.current[key].toLocaleString()} ${title}`}
            color={color}
            points={result.days.map((day) => ({ time: Date.parse(day.timestamp), value: day[key] }))}
            accessories={[
              {
                text: `${selection.period} · ${percentageChange(result.current[key], result.previous[key])}`,
                tooltip: `${selection.projectName} · Compared with the preceding ${selection.period} · Updated ${new Date(result.updatedAt).toLocaleString()}`,
              },
            ]}
          />
        ))}
    </Widget.Charts>
  );
}
