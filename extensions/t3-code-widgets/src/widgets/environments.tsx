import { getPreferenceValues, Widget } from "@raycast/api";
import { useMemo } from "react";
import { useHiddenMachines } from "../hidden-machines";
import { arrangeMachines, chosenMetrics, widgetRows } from "../model";
import { CardActions, machineIcon, metrics } from "../presentation";
import { useActivity } from "../use-activity";

export default function Environments() {
  const { machines, loading, error } = useActivity("environments");
  const { metric1, metric2, metric3, connectedFirst, limit } = getPreferenceValues<Preferences.Widgets.Environments>();
  const { hidden } = useHiddenMachines("environments", machines);
  const selected = chosenMetrics([metric1, metric2, metric3]);
  const shown = useMemo(() => arrangeMachines(machines, connectedFirst, hidden), [machines, connectedFirst, hidden]);
  const rows = widgetRows(shown, limit);
  return (
    <Widget.List layout="rows" isLoading={loading || !hidden} actions={<CardActions hideEnvironments />}>
      <Widget.EmptyState title={error ?? "No environments"} />
      {rows.map((m) => (
        <Widget.List.Item
          key={m.id}
          id={m.id}
          title={m.name}
          icon={machineIcon(m)}
          accessories={metrics(m, selected)}
          actions={<CardActions id={m.id} hideEnvironments />}
        />
      ))}
    </Widget.List>
  );
}
