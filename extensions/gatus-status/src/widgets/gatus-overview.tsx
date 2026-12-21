import { Widget } from "@raycast/api";
import { getStatus } from "../gatus";
import { useWidgetStatuses } from "../widget-statuses";

export default function GatusOverview() {
  const { endpoints, emptyState, isLoading, actions } = useWidgetStatuses();
  const total = endpoints.length;
  if (!total) return <Widget.Status isLoading={isLoading} actions={actions} {...emptyState} />;

  const counts = { UP: 0, DOWN: 0, UNKNOWN: 0 };
  for (const endpoint of endpoints) counts[getStatus(endpoint)]++;
  let title = "All systems operational";
  if (counts.DOWN === total) title = "All endpoints down";
  else if (counts.DOWN) title = `${counts.DOWN} endpoint${counts.DOWN === 1 ? "" : "s"} down`;
  else if (counts.UNKNOWN) title = "Status incomplete";

  const subtitle = `${counts.UP} of ${total} up` + (counts.UNKNOWN ? ` · ${counts.UNKNOWN} unknown` : "");
  return <Widget.Status isLoading={isLoading} actions={actions} title={title} subtitle={subtitle} />;
}
