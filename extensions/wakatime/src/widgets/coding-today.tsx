import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { openInsights } from "../utils/open-insights";
import { useWidgetSummary } from "../hooks/use-widget-summary";
import { shortTime } from "../utils/charts";
import { breakdown, dailyGoalProgress } from "../utils/insights";

export default function CodingToday() {
  const { dailyGoal } = getPreferenceValues<Preferences.Widgets.CodingToday>();
  const goal = Number(dailyGoal);
  const { summary, isLoading, actions, emptyState } = useWidgetSummary({ range: "Today" }, 5);
  const seconds = summary?.cumulative_total.seconds ?? 0;

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {emptyState}
      {summary && (
        <Widget.Stats.Item
          title={goal > 0 ? `Today · ${goal}h goal` : "Today"}
          value={shortTime(seconds)}
          color={Color.Green}
          fraction={dailyGoalProgress(seconds, goal)}
        />
      )}
      {summary &&
        (["languages", "projects", "editors"] as const).map((dimension) => {
          const top = breakdown(summary, dimension)[0];
          if (!top) return null;
          return (
            <Widget.Stats.Item
              key={dimension}
              id={dimension}
              title={top.name}
              value={shortTime(top.seconds)}
              actions={
                <ActionPanel>
                  <Action
                    title="Open Coding Insights"
                    icon={Icon.BarChart}
                    onAction={() => openInsights({ range: "Today", dimension })}
                  />
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.Stats>
  );
}
