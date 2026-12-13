import { ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { loadAnalytics, percentageChange } from "./analytics/api";
import { FeatureActions, FeatureViewProps, PeriodSelector, ProjectFeatureCommand } from "./project-insights/command";

export default function WebAnalyticsCommand() {
  return (
    <ProjectFeatureCommand feature="web-analytics">{(props) => <AnalyticsView {...props} />}</ProjectFeatureCommand>
  );
}
function AnalyticsView(props: FeatureViewProps) {
  const { selection } = props;
  const { data, isLoading, error, mutate } = usePromise(loadAnalytics, [selection], {
    onError: () => {
      /* Display the API error below. */
    },
  });
  const actions = (
    <ActionPanel>
      <FeatureActions
        feature="web-analytics"
        {...props}
        refresh={async () => {
          await mutate(loadAnalytics(selection, true));
        }}
      />
    </ActionPanel>
  );
  return (
    <List
      searchBarPlaceholder="Search Analytics…"
      navigationTitle={`${selection.projectName} · Web Analytics`}
      isLoading={isLoading}
      searchBarAccessory={<PeriodSelector {...props} />}
      actions={actions}
    >
      <List.EmptyView
        title={error ? "Web Analytics unavailable" : "No analytics data"}
        description={error?.message ?? "Enable Web Analytics on the selected project"}
      />
      {!error && data && (
        <>
          <List.Section
            title={`${selection.projectName} · Production · ${selection.period}`}
            subtitle={`Updated ${new Date(data.updatedAt).toLocaleTimeString()}`}
          >
            {(
              [
                ["visitors", "Visitors", Icon.TwoPeople],
                ["pageviews", "Page Views", Icon.Eye],
              ] as const
            ).map(([key, title, icon]) => {
              const change = percentageChange(data.current[key], data.previous[key]);
              return (
                <List.Item
                  key={key}
                  title={title}
                  icon={icon}
                  accessories={[
                    { text: data.current[key].toLocaleString() },
                    {
                      text: change,
                      icon: change.startsWith("-") ? Icon.ArrowDown : Icon.ArrowUp,
                      tooltip: "Compared with the preceding equal-length period",
                    },
                  ]}
                  actions={actions}
                />
              );
            })}
          </List.Section>
          <List.Section title="Daily Traffic · UTC" subtitle="Visitors / Page Views">
            {data.days.map((day) => (
              <List.Item
                key={day.timestamp}
                title={new Date(day.timestamp).toLocaleDateString(undefined, { timeZone: "UTC" })}
                icon={{ source: Icon.Calendar, tintColor: Color.Blue }}
                accessories={[
                  { text: day.visitors.toLocaleString(), icon: Icon.TwoPeople, tooltip: "Visitors" },
                  { text: day.pageviews.toLocaleString(), icon: Icon.Eye, tooltip: "Page views" },
                ]}
                actions={actions}
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
