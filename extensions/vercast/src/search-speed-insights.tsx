import { ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatMetric, loadSpeedInsights, rating } from "./speed-insights/api";
import { FeatureActions, FeatureViewProps, PeriodSelector, ProjectFeatureCommand } from "./project-insights/command";
export default function SpeedInsightsCommand() {
  return (
    <ProjectFeatureCommand feature="speed-insights">
      {(props) => <SpeedInsightsView {...props} />}
    </ProjectFeatureCommand>
  );
}
function SpeedInsightsView(props: FeatureViewProps) {
  const { selection } = props;
  const { data, isLoading, error, mutate } = usePromise(loadSpeedInsights, [selection], {
    onError: () => {
      /* Display the API error below. */
    },
  });
  const actions = (
    <ActionPanel>
      <FeatureActions
        feature="speed-insights"
        {...props}
        refresh={async () => {
          await mutate(loadSpeedInsights(selection, true));
        }}
      />
    </ActionPanel>
  );
  return (
    <List
      searchBarPlaceholder="Search Performance Metrics…"
      navigationTitle={`${selection.projectName} · Speed Insights`}
      isLoading={isLoading}
      isShowingDetail
      searchBarAccessory={<PeriodSelector {...props} />}
      actions={actions}
    >
      <List.EmptyView
        title={error ? "Speed Insights unavailable" : "No performance data"}
        description={error?.message ?? "Enable Speed Insights on the project and collect production visits"}
      />
      {!error &&
        data?.metrics.map((metric) => {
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
            <List.Item
              key={metric.id}
              title={metric.name}
              subtitle={metric.label}
              icon={{ source: Icon.Gauge, tintColor: color }}
              accessories={[{ text: { value: formatMetric(metric), color } }, { text: status }]}
              actions={actions}
              detail={
                <List.Item.Detail
                  markdown={`## ${metric.label}\n\n${metric.error ?? (metric.value === undefined ? "No samples in this period. Missing data is not treated as a zero or a passing metric." : `**${formatMetric(metric)}** · ${status}`)}\n\nProduction data · p75 · ${selection.period}\n\nThis is the percentile for the whole requested period, not an average of daily percentiles.`}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Project" text={selection.projectName} />
                      <List.Item.Detail.Metadata.Label
                        title="Good"
                        text={`≤ ${metric.good}${metric.unit === "ms" ? " ms" : ""}`}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Needs Improvement"
                        text={`≤ ${metric.poor}${metric.unit === "ms" ? " ms" : ""}`}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Updated"
                        text={new Date(data.updatedAt).toLocaleString()}
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
            />
          );
        })}
    </List>
  );
}
