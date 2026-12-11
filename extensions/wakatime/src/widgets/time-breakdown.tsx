import { getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useWidgetSummary } from "../hooks/use-widget-summary";
import { shortTime } from "../utils/charts";
import { breakdown } from "../utils/insights";

const icons = { languages: Icon.CodeBlock, projects: Icon.Folder, editors: Icon.Terminal };

export default function TimeBreakdown() {
  const { groupBy = "languages", period = "Last 7 Days" } = getPreferenceValues<Preferences.Widgets.TimeBreakdown>();
  const { summary, isLoading, actions, emptyState } = useWidgetSummary({ range: period, dimension: groupBy }, 10);
  const entries = summary ? breakdown(summary, groupBy).slice(0, 12) : [];
  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={actions}>
      {emptyState}
      {entries.map(({ name, seconds, percent }) => (
        <Widget.List.Item
          key={name}
          title={name}
          icon={icons[groupBy]}
          accessories={[{ text: shortTime(seconds), tooltip: `${percent.toFixed(1)}% · ${period}` }]}
        />
      ))}
    </Widget.List>
  );
}
