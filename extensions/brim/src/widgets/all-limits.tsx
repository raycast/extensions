import { Widget } from "@raycast/api";
import { agentIcon, useLimitsWidget } from "../components/WidgetParts";
import { formatResetTime, levelColor } from "../utils/usage-limits-formatter";
import { widgetReadings } from "../utils/widget-data";

export default function AllLimits() {
  const { agents, isLoading, empty, actions } = useLimitsWidget();
  return (
    <Widget.List isLoading={isLoading} actions={actions} layout={Widget.List.Layout.Rows}>
      <Widget.EmptyState {...empty} />
      {widgetReadings(agents)
        .slice(0, 12)
        .map((limit) => (
          <Widget.List.Item
            key={limit.id}
            title={`${limit.agent} ${limit.label}`}
            subtitle={limit.stale ? "May be stale" : limit.resetsAt ? formatResetTime(limit.resetsAt) : undefined}
            icon={agentIcon(limit.kind)}
            accessories={
              limit.percent !== null
                ? [{ text: { value: `${Math.round(limit.percent)}%`, color: levelColor(limit.percent) } }]
                : limit.value
                  ? [{ text: { value: limit.value } }]
                  : undefined
            }
          />
        ))}
    </Widget.List>
  );
}
