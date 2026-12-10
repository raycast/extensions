import { Widget } from "@raycast/api";

import { WIDGET_AGENTS } from "../agents/widget-agents.ts";
import { cardActions, gaugeActions, useWidgetGauges } from "../agents/widget-shared.tsx";

/**
 * Each agent's symbol fills with its quota inside a progress ring in the
 * warning color, with the percentage and (optionally) the agent name and reset
 * time beside it. What's shown is set in the widget's own preferences.
 */
export default function AgentUsageWidget() {
  const { gauges, isLoading, error, refresh } = useWidgetGauges();

  return (
    <Widget.Gauges isLoading={isLoading} variant={Widget.Gauges.Variant.Ring} actions={cardActions(refresh)}>
      {error ? (
        <Widget.EmptyState title="Couldn't load usage" subtitle="Refresh, or open Agent Usage for details" />
      ) : (
        <Widget.EmptyState title="No agents selected" subtitle="Choose agents in this widget's settings" />
      )}
      {gauges?.map((gauge) => (
        <Widget.Gauges.Item
          key={gauge.id}
          id={gauge.id}
          title={gauge.title}
          subtitle={gauge.subtitle}
          icon={gauge.icon}
          value={gauge.value}
          fraction={gauge.fraction}
          color={gauge.color}
          tooltip={gauge.tooltip}
          actions={gaugeActions(gauge.detailsId, WIDGET_AGENTS[gauge.agentId].name, refresh)}
        />
      ))}
    </Widget.Gauges>
  );
}
