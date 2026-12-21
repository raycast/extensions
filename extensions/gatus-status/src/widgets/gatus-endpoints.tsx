import { Icon, Widget } from "@raycast/api";
import { getEndpointRows } from "../endpoint-status";
import { statusColors } from "../gatus";
import { useWidgetStatuses } from "../widget-statuses";

export default function GatusEndpoints() {
  const { endpoints, emptyState, isLoading, actions } = useWidgetStatuses();
  const rows = getEndpointRows(endpoints);

  const showGroups = rows.some(({ endpoint }) => endpoint.group !== rows[0].endpoint.group);

  return (
    <Widget.List isLoading={isLoading} actions={actions} layout={Widget.List.Layout.Rows}>
      <Widget.EmptyState {...emptyState} />
      {rows.map(({ endpoint, status }) => (
        <Widget.List.Item
          key={endpoint.key}
          id={endpoint.key}
          title={endpoint.name}
          subtitle={showGroups ? endpoint.group : undefined}
          icon={{ source: Icon.Circle, tintColor: statusColors[status] }}
          accessories={[
            { text: status, tooltip: endpoint.group ? `${endpoint.name} · ${endpoint.group}` : endpoint.name },
          ]}
        />
      ))}
    </Widget.List>
  );
}
