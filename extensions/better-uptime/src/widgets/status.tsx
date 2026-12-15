import { Action, ActionPanel, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { getDashboardListUrl } from "../format";
import { HeartbeatItem, MonitorItem } from "../interface";
import { getErrorMessage } from "../utils";
import { ActionOpenCommand, ActionRefresh, useRefreshWhileVisible, useTeamId } from "../widget-actions";
import { getStatusSummary } from "../widget-data";

export default function StatusWidget() {
  const teamId = useTeamId();
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (team: string) => {
      const [monitors, heartbeats] = await Promise.all([
        fetchAllPages<MonitorItem>(endpoints.monitors, team),
        fetchAllPages<HeartbeatItem>(endpoints.heartbeats, team),
      ]);

      return { monitors, heartbeats };
    },
    [teamId],
    // Widgets can't show toasts while they load, so the error goes on the card.
    // Previous data isn't kept when the team changes, so the card never shows another team's content.
    { onError: () => {} },
  );

  useRefreshWhileVisible(revalidate, 60);

  const summary = data ? getStatusSummary(data.monitors, data.heartbeats) : undefined;
  const actions = (
    <ActionPanel>
      <ActionOpenCommand title="Open Monitors" name="monitors" />
      <ActionOpenCommand title="Open Heartbeats" name="heartbeats" />
      <Action.OpenInBrowser
        title="Open in Better Stack"
        icon="command-icon.png"
        url={getDashboardListUrl("monitors")}
      />
      <ActionRefresh onAction={revalidate} />
    </ActionPanel>
  );

  if (error && !summary) {
    return (
      <Widget.Status
        isLoading={isLoading}
        title="Couldn't Load Status"
        subtitle={getErrorMessage(error)}
        actions={actions}
      />
    );
  }

  return (
    <Widget.Status
      isLoading={isLoading}
      title={summary?.title ?? "Better Stack"}
      subtitle={summary?.subtitle}
      actions={actions}
    />
  );
}
