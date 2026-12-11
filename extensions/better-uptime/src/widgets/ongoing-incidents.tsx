import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, showToast, Toast, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { apiFetch, fetchTeamLogos } from "../api";
import { endpoints, incidentStatusMap } from "../constants";
import { formatShortDuration, getDashboardListUrl, getDashboardUrl } from "../format";
import { IncidentItem, IncidentsResponse } from "../interface";
import { getTeamIcon, hasSeveralTeams } from "../team";
import { getErrorMessage } from "../utils";
import { ActionOpenCommand, ActionRefresh, useRefreshWhileVisible, useTeamId } from "../widget-actions";

// A widget shows up to twelve items
const LIMIT = 12;

function getIncidentName(incident: IncidentItem) {
  return incident.attributes.name || incident.attributes.cause || `Incident ${incident.id}`;
}

export default function OngoingIncidentsWidget() {
  const teamId = useTeamId();
  const { data, error, isLoading, revalidate } = useCachedPromise(
    // The team is only there so that each team's incidents are cached separately
    async (...[limit]: [limit: number, teamId: string]) => {
      const result = await apiFetch<IncidentsResponse>(
        `${endpoints.incidents}?resolved=false&sort=-started_at&per_page=${limit}`,
      );
      // Team logos are only shown, and so only loaded, when the incidents belong to different teams
      const teamLogos = hasSeveralTeams(result.data) ? await fetchTeamLogos() : {};

      return { incidents: result.data, teamLogos };
    },
    [LIMIT, teamId],
    // Widgets can't show toasts while they load, so the error goes on the card
    { keepPreviousData: true, onError: () => {} },
  );
  const incidents = data?.incidents;
  const showTeam = hasSeveralTeams(incidents ?? []);

  useRefreshWhileVisible(revalidate, 60);

  // Toasts and alerts are fine here, because these run from an action
  async function update(incident: IncidentItem, action: "acknowledge" | "resolve") {
    if (
      action === "resolve" &&
      !(await confirmAlert({
        title: "Resolve Incident?",
        message: `"${getIncidentName(incident)}" will be marked as resolved, and everyone who was alerted gets notified.`,
        primaryAction: { title: "Resolve", style: Alert.ActionStyle.Default },
      }))
    ) {
      return;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: action === "resolve" ? "Resolving incident..." : "Acknowledging incident...",
    });

    try {
      await apiFetch(`${endpoints.incidents}/${incident.id}/${action}`, { method: "POST" });

      toast.style = Toast.Style.Success;
      toast.title = action === "resolve" ? "Incident resolved" : "Incident acknowledged";
      revalidate();
    } catch (updateError) {
      toast.style = Toast.Style.Failure;
      toast.title = action === "resolve" ? "Unable to resolve incident" : "Unable to acknowledge incident";
      toast.message = getErrorMessage(updateError);
    }
  }

  const now = Date.now();

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <ActionOpenCommand title="Open Incidents" name="incidents" />
          <Action.OpenInBrowser
            title="Open in Better Stack"
            icon="command-icon.png"
            url={getDashboardListUrl("incidents")}
          />
          <ActionRefresh onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error && !incidents ? (
        <Widget.EmptyState title="Couldn't Load Incidents" subtitle={getErrorMessage(error)} />
      ) : (
        <Widget.EmptyState title="No Ongoing Incidents" subtitle="Everything is running smoothly" />
      )}

      {(incidents ?? []).map((incident) => {
        const { attributes } = incident;
        const isAcknowledged = attributes.status === "Acknowledged";
        const started = attributes.started_at ? new Date(attributes.started_at).getTime() : undefined;

        return (
          <Widget.List.Item
            key={incident.id}
            id={incident.id}
            icon={{
              value: incidentStatusMap[attributes.status] ?? incidentStatusMap.Unconfirmed,
              tooltip: attributes.status,
            }}
            title={getIncidentName(incident)}
            subtitle={
              attributes.name && attributes.cause
                ? { value: attributes.cause, color: isAcknowledged ? Color.Orange : Color.Red }
                : undefined
            }
            accessories={[
              ...(started
                ? [{ text: formatShortDuration((now - started) / 1000), tooltip: "How long it's been going on" }]
                : []),
              // Last on the row, and only when the incidents belong to different teams
              ...(showTeam && attributes.team_name
                ? [{ icon: getTeamIcon(data?.teamLogos[attributes.team_id ?? ""]), tooltip: attributes.team_name }]
                : []),
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open in Better Stack"
                  icon="command-icon.png"
                  url={getDashboardUrl("incidents", incident.id, attributes.team_id)}
                />
                {!isAcknowledged && (
                  <Action title="Acknowledge" icon={Icon.Eye} onAction={() => update(incident, "acknowledge")} />
                )}
                <Action title="Resolve" icon={Icon.CheckCircle} onAction={() => update(incident, "resolve")} />
                {attributes.url && <Action.OpenInBrowser title="Open URL in Browser" url={attributes.url} />}
                <Action.CopyToClipboard title="Copy Incident ID" content={incident.id} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
