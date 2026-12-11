import { useState } from "react";
import { Action, ActionPanel, Color, List, useNavigation } from "@raycast/api";
import { ActionCopyScreenshotUrl, ActionDeleteIncident, ActionOpenInBetterStack } from "./actions";
import { getApiUrl, getAuthHeaders } from "./api";
import { getTeamId, hasSeveralTeams } from "./team";
import { IncidentItem, IncidentsResponse } from "./interface";
import { useFetch } from "@raycast/utils";
import { endpoints, incidentStatusMap } from "./constants";
import AddIncidentCommand from "./add-incident";
import { formatDateTime, getIncidentDuration } from "./utils";

export default function IncidentsCommand() {
  const { push } = useNavigation();
  // Read once, so every page that is loaded later belongs to the same team
  const [teamId] = useState(getTeamId);

  const {
    isLoading: isLoadingUnresolvedIncidents,
    data: unresolvedIncidents,
    revalidate: revalidateUnresolvedIncidents,
    pagination: unresolvedPagination,
  } = useFetch<IncidentsResponse, undefined, IncidentItem[]>(
    (options) => getApiUrl(`${endpoints.incidents}?resolved=false&page=${options.page + 1}`, teamId),
    {
      headers: getAuthHeaders(),
      mapResult(result) {
        return {
          data: result.data,
          hasMore: !!result.pagination.next,
        };
      },
      keepPreviousData: true,
    },
  );

  const {
    isLoading: isLoadingResolvedIncidents,
    data: resolvedIncidents,
    revalidate: revalidateResolvedIncidents,
    pagination: resolvedPagination,
  } = useFetch<IncidentsResponse, undefined, IncidentItem[]>(
    (options) => getApiUrl(`${endpoints.incidents}?resolved=true&page=${options.page + 1}`, teamId),
    {
      headers: getAuthHeaders(),
      mapResult(result) {
        return {
          data: result.data,
          hasMore: !!result.pagination.next,
        };
      },
      keepPreviousData: true,
    },
  );

  const pagination = unresolvedPagination?.hasMore
    ? unresolvedPagination
    : resolvedPagination?.hasMore
      ? resolvedPagination
      : undefined;

  const isLoading = isLoadingResolvedIncidents || isLoadingUnresolvedIncidents;
  // With all teams selected, each incident says which team it belongs to
  const showTeam = hasSeveralTeams([...(unresolvedIncidents ?? []), ...(resolvedIncidents ?? [])]);

  if (!isLoading && !unresolvedIncidents?.length && !resolvedIncidents?.length) {
    return (
      <List
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action title="Add Incident" onAction={() => push(<AddIncidentCommand />)} />
          </ActionPanel>
        }
      >
        <List.EmptyView title="No Incidents" description="You can add an incident using the 'Add Incident' command." />
      </List>
    );
  }

  return (
    <List isShowingDetail isLoading={isLoading} pagination={pagination}>
      {!!unresolvedIncidents?.length && (
        <List.Section title="Unresolved">
          {unresolvedIncidents?.map((item) => (
            <Incident key={item.id} item={item} onDeleted={revalidateUnresolvedIncidents} showTeam={showTeam} />
          ))}
        </List.Section>
      )}
      {!!resolvedIncidents?.length && (
        <List.Section title="Resolved">
          {resolvedIncidents?.map((item) => (
            <Incident key={item.id} item={item} onDeleted={revalidateResolvedIncidents} showTeam={showTeam} />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function Incident({ item, onDeleted, showTeam }: { item: IncidentItem; onDeleted: () => void; showTeam: boolean }) {
  // Incidents that weren't raised by a monitor can have no name
  const name = item.attributes.name || item.attributes.cause || `Incident ${item.id}`;

  return (
    <List.Item
      icon={incidentStatusMap[item.attributes.status] || incidentStatusMap.Unconfirmed}
      title={name}
      detail={
        <List.Item.Detail
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label
                title="General"
                text={{
                  color: Color.SecondaryText,
                  value: `ID: ${item.id}`,
                }}
              />
              <List.Item.Detail.Metadata.Label title="Name" text={name} />
              {item.attributes.cause && <List.Item.Detail.Metadata.Label title="Cause" text={item.attributes.cause} />}
              <List.Item.Detail.Metadata.Label title="Status" text={item.attributes.status} />
              {showTeam && item.attributes.team_name && (
                <List.Item.Detail.Metadata.Label title="Team" text={item.attributes.team_name} />
              )}

              {item.attributes.url && (
                <List.Item.Detail.Metadata.Link title="URL" text={item.attributes.url} target={item.attributes.url} />
              )}

              {item.attributes.http_method && (
                <List.Item.Detail.Metadata.Label title="HTTP Method" text={item.attributes.http_method.toUpperCase()} />
              )}

              {item.attributes.regions && item.attributes.regions.length > 0 && (
                <List.Item.Detail.Metadata.TagList title="Regions">
                  {item.attributes.regions.map((region) => (
                    <List.Item.Detail.Metadata.TagList.Item key={region} text={region.toUpperCase()} />
                  ))}
                </List.Item.Detail.Metadata.TagList>
              )}

              <List.Item.Detail.Metadata.Separator />

              <List.Item.Detail.Metadata.Label title="Timeline" />
              <List.Item.Detail.Metadata.Label title="Started At" text={formatDateTime(item.attributes.started_at)} />
              <List.Item.Detail.Metadata.Label title="Duration" text={getIncidentDuration(item)} />

              {item.attributes.acknowledged_at && (
                <>
                  <List.Item.Detail.Metadata.Label
                    title="Acknowledged At"
                    text={formatDateTime(item.attributes.acknowledged_at)}
                  />
                  {item.attributes.acknowledged_by && (
                    <List.Item.Detail.Metadata.Label
                      title="Acknowledged By"
                      text={item.attributes.acknowledged_by.name}
                    />
                  )}
                </>
              )}

              {item.attributes.resolved_at && (
                <>
                  <List.Item.Detail.Metadata.Label
                    title="Resolved At"
                    text={formatDateTime(item.attributes.resolved_at)}
                  />
                  {item.attributes.resolved_by && (
                    <List.Item.Detail.Metadata.Label title="Resolved By" text={item.attributes.resolved_by.name} />
                  )}
                </>
              )}

              <List.Item.Detail.Metadata.Separator />

              <List.Item.Detail.Metadata.Label title="Notifications" />
              <List.Item.Detail.Metadata.Label title="Call" text={item.attributes.call ? "Yes" : "No"} />
              <List.Item.Detail.Metadata.Label title="SMS" text={item.attributes.sms ? "Yes" : "No"} />
              <List.Item.Detail.Metadata.Label title="Email" text={item.attributes.email ? "Yes" : "No"} />
              <List.Item.Detail.Metadata.Label title="Push" text={item.attributes.push ? "Yes" : "No"} />

              {(item.attributes.screenshot_url || item.attributes.response_url || item.attributes.origin_url) && (
                <>
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Label title="Resources" />

                  {item.attributes.screenshot_url && (
                    <List.Item.Detail.Metadata.Link
                      title="Screenshot"
                      text="View Screenshot"
                      target={item.attributes.screenshot_url}
                    />
                  )}

                  {item.attributes.response_url && (
                    <List.Item.Detail.Metadata.Link
                      title="Response Body"
                      text="View Response"
                      target={item.attributes.response_url}
                    />
                  )}

                  {item.attributes.origin_url && (
                    <List.Item.Detail.Metadata.Link
                      title="Origin"
                      text="View Origin"
                      target={item.attributes.origin_url}
                    />
                  )}
                </>
              )}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <ActionOpenInBetterStack resource="incidents" item={item} />
          {item.attributes.url && <Action.OpenInBrowser title="Open URL in Browser" url={item.attributes.url} />}
          {item.attributes.screenshot_url && (
            <>
              <Action.OpenInBrowser title="Open Screenshot in Browser" url={item.attributes.screenshot_url} />
              <ActionCopyScreenshotUrl url={item.attributes.screenshot_url} />
            </>
          )}
          {item.attributes.response_url && (
            <Action.OpenInBrowser title="View Response Body" url={item.attributes.response_url} />
          )}
          <Action.CopyToClipboard title="Copy Incident ID" content={item.id} />
          <ActionPanel.Section>
            <ActionDeleteIncident item={item} onDeleted={onDeleted} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
