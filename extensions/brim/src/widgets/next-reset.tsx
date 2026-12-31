import { Widget } from "@raycast/api";
import { useLimitsWidget } from "../components/WidgetParts";
import { levelColor } from "../utils/usage-limits-formatter";
import { nextReset, widgetLimits } from "../utils/widget-data";

export default function NextReset() {
  const { agents, isLoading, empty, actions } = useLimitsWidget();
  const limits = widgetLimits(agents);
  const next = nextReset(limits);
  const hasReadings = agents.some((agent) => agent.limits.length > 0);
  const unused = limits.length > 0 && limits.every((limit) => limit.percent === 0);
  return (
    <Widget.Timer
      isLoading={isLoading}
      actions={actions}
      title={next ? `${next.agent} ${next.label}` : "Next Reset"}
      subtitle={next && `${Math.round(next.percent)}% used${next.stale ? " · May be stale" : ""}`}
      endsAt={next?.endsAt}
      duration={next?.windowHours ? next.windowHours * 3600_000 : undefined}
      color={next && levelColor(next.percent)}
    >
      <Widget.EmptyState
        {...(unused
          ? { title: "Nothing to Reset", subtitle: "No limits in use right now" }
          : hasReadings
            ? { title: "No Upcoming Reset", subtitle: "No upcoming reset time available" }
            : empty)}
      />
    </Widget.Timer>
  );
}
