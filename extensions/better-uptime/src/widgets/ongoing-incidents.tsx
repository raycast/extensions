import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { apiFetch, fetchTeamLogos } from "../api";
import { endpoints, incidentStatusMap } from "../constants";
import { formatShortDuration, getDashboardListUrl, getDashboardUrl } from "../format";
import { getIncidentName } from "../incident";
import { updateIncident } from "../incident-actions";
import { IncidentsResponse } from "../interface";
import { getTeamIcon, hasSeveralTeams } from "../team";
import { getErrorMessage } from "../utils";
import { ActionOpenCommand, ActionRefresh, useRefreshWhileVisible, useTeamId } from "../widget-actions";

// A widget shows up to twelve items
const LIMIT = 12;

export default function OngoingIncidentsWidget() {
  const teamId = useTeamId();
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (team: string) => {
      const result = await apiFetch<IncidentsResponse>(
        `${endpoints.incidents}?resolved=false&sort=-started_at&per_page=${LIMIT}`,
        { teamId: team },
      );
      // Team logos are only shown, and so only loaded, when the incidents belong to different teams
      const teamLogos = hasSeveralTeams(result.data) ? await fetchTeamLogos() : {};

      return { incidents: result.data, teamLogos };
    },
    [teamId],
    // Widgets can't show toasts while they load, so the error goes on the card.
    // Previous data isn't kept when the team changes, so the card never shows another team's content.
    { onError: () => {} },
  );
  const incidents = data?.incidents;
  const showTeam = hasSeveralTeams(incidents ?? []);

  useRefreshWhileVisible(revalidate, 60);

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
                  <Action
                    title="Acknowledge"
                    icon={Icon.Eye}
                    onAction={() => updateIncident(incident, "acknowledge", revalidate)}
                  />
                )}
                <Action
                  title="Resolve"
                  icon={Icon.CheckCircle}
                  onAction={() => updateIncident(incident, "resolve", revalidate)}
                />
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
