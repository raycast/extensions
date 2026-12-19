import { Color, List } from "@raycast/api";

import type { Dashboard, DashboardDetail } from "../lib/metrix";
import { formatDashboardDetailMarkdown, formatTimestamp } from "../lib/presenters";
import type { DetailLoadState } from "../lib/view-state";

export function DashboardDetailPane({
  dashboard,
  detailState,
}: {
  dashboard: Dashboard;
  detailState: DetailLoadState<DashboardDetail>;
}) {
  const detail = detailState.status === "ready" || detailState.status === "loading" ? detailState.data : undefined;
  const updatedAt = formatTimestamp(detail?.updated_at);

  return (
    <List.Item.Detail
      isLoading={detailState.status === "loading"}
      markdown={formatDashboardDetailMarkdown(dashboard, detailState)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Status" text={dashboard.enabled ? dashboard.status : "disabled"} />
          <List.Item.Detail.Metadata.Label title="Dashboard ID" text={dashboard.dashboard_id} />
          {dashboard.id !== dashboard.dashboard_id && (
            <List.Item.Detail.Metadata.Label title="Instance ID" text={dashboard.id} />
          )}
          {dashboard.version && <List.Item.Detail.Metadata.Label title="Version" text={`v${dashboard.version}`} />}
          {dashboard.group && <List.Item.Detail.Metadata.Label title="Group" text={dashboard.group} />}
          {dashboard.category && <List.Item.Detail.Metadata.Label title="Category" text={dashboard.category} />}
          {dashboard.disabled_reason && (
            <List.Item.Detail.Metadata.Label title="Disabled Reason" text={dashboard.disabled_reason} />
          )}
          {updatedAt && <List.Item.Detail.Metadata.Label title="Updated" text={updatedAt} />}
          {dashboard.update_available && (
            <List.Item.Detail.Metadata.TagList title="Updates">
              <List.Item.Detail.Metadata.TagList.Item
                text={dashboard.update_incompatible ? "Requires Newer App" : "Update Available"}
                color={dashboard.update_incompatible ? Color.Orange : Color.Blue}
              />
            </List.Item.Detail.Metadata.TagList>
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
