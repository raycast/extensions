import { Widget } from "@raycast/api";
import { agentIcon, useLimitsWidget } from "../components/WidgetParts";
import { levelColor } from "../utils/usage-limits-formatter";
import { tightestLimits } from "../utils/widget-data";

export default function AgentLimits() {
  const { agents, isLoading, empty, actions } = useLimitsWidget();
  return (
    <Widget.Gauges isLoading={isLoading} actions={actions}>
      <Widget.EmptyState {...empty} />
      {tightestLimits(agents)
        .slice(0, 12)
        .map((limit) => (
          <Widget.Gauges.Item
            key={limit.id}
            title={limit.agent}
            subtitle={limit.label}
            icon={agentIcon(limit.kind)}
            fraction={limit.percent / 100}
            color={levelColor(limit.percent)}
            isStale={limit.stale}
          />
        ))}
    </Widget.Gauges>
  );
}
