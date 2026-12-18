import { Action, ActionPanel, Color, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { ActionCopyScreenshotUrl, ActionDeleteIncident, ActionOpenInBetterStack } from "./actions";
import AddIncidentCommand from "./add-incident";
import { apiFetch, fetchAllPages } from "./api";
import { endpoints, INCIDENTS_PAGE_SIZE, incidentStatusMap } from "./constants";
import { formatTimeline, getIncidentName, IncidentFilter, matchesFilter } from "./incident";
import { IncidentStateActions } from "./incident-actions";
import { IncidentItem, IncidentsResponse, IncidentTimelineItem } from "./interface";
import { getTeamId, hasSeveralTeams } from "./team";
import { formatDateTime, getErrorMessage, getIncidentDuration } from "./utils";

const filters: { value: IncidentFilter; title: string }[] = [
  { value: "ongoing", title: "Ongoing" },
  { value: "acknowledged", title: "Acknowledged" },
  { value: "resolved", title: "Resolved" },
];

export default function IncidentsCommand() {
  // Read once, so every page that is loaded later belongs to the same team
  const [teamId] = useState(getTeamId);
  const [filter, setFilter] = useState<IncidentFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Unresolved incidents are few, so all of them are loaded. Resolved ones go back years, so they come a page at a time.
  const unresolved = useCachedPromise(
    (team: string) => fetchAllPages<IncidentItem>(`${endpoints.incidents}?resolved=false`, team, INCIDENTS_PAGE_SIZE),
    [teamId],
  );
  const resolved = useCachedPromise(
    (team: string) =>
      async ({ page }: { page: number }) => {
        const result = await apiFetch<IncidentsResponse>(
          `${endpoints.incidents}?resolved=true&per_page=${INCIDENTS_PAGE_SIZE}&page=${page + 1}`,
          { teamId: team },
        );

        return { data: result.data, hasMore: !!result.pagination?.next };
      },
    [teamId],
  );

  const revalidate = () => {
    unresolved.revalidate();
    resolved.revalidate();
  };

  const showsResolved = filter === "all" || filter === "resolved";
  const unresolvedIncidents = (unresolved.data ?? []).filter((incident) => matchesFilter(incident, filter));
  const resolvedIncidents = showsResolved ? (resolved.data ?? []) : [];
  const isEmpty = unresolvedIncidents.length === 0 && resolvedIncidents.length === 0;
  const error = unresolved.error ?? resolved.error;
  // With all teams selected, each incident says which team it belongs to
  const showTeam = hasSeveralTeams([...(unresolved.data ?? []), ...(resolved.data ?? [])]);

  return (
    <List
      isShowingDetail={!isEmpty}
      isLoading={unresolved.isLoading || resolved.isLoading}
      // More resolved incidents load as the list is scrolled, when they're shown
      pagination={showsResolved ? resolved.pagination : undefined}
      searchBarPlaceholder="Search incidents by name, cause or URL"
      onSelectionChange={setSelectedId}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Status" onChange={(value) => setFilter(value as IncidentFilter)}>
          <List.Dropdown.Item title="All Incidents" value="all" />
          <List.Dropdown.Section>
            {filters.map(({ value, title }) => (
              <List.Dropdown.Item key={value} title={title} value={value} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
      actions={
        <ActionPanel>
          <ListActions onChanged={revalidate} />
        </ActionPanel>
      }
    >
      {error && isEmpty ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Couldn't Load Incidents"
          description={getErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title={
            filter === "all" ? "No Incidents" : `No ${filters.find(({ value }) => value === filter)?.title} Incidents`
          }
          description={filter === "all" ? "Press Enter to report one." : "Try another status."}
        />
      )}

      <List.Section title="Unresolved" subtitle={String(unresolvedIncidents.length)}>
        {unresolvedIncidents.map((item) => (
          <Incident
            key={item.id}
            item={item}
            isSelected={item.id === selectedId}
            showTeam={showTeam}
            onChanged={revalidate}
          />
        ))}
      </List.Section>
      <List.Section title="Resolved">
        {resolvedIncidents.map((item) => (
          <Incident
            key={item.id}
            item={item}
            isSelected={item.id === selectedId}
            showTeam={showTeam}
            onChanged={revalidate}
          />
        ))}
      </List.Section>
    </List>
  );
}

function ListActions({ onChanged }: { onChanged: () => void }) {
  const { push } = useNavigation();

  return (
    <>
      <Action
        title="Add Incident"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        onAction={() => push(<AddIncidentCommand />)}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onChanged}
      />
    </>
  );
}

function Incident({
  item,
  isSelected,
  showTeam,
  onChanged,
}: {
  item: IncidentItem;
  isSelected: boolean;
  showTeam: boolean;
  onChanged: () => void;
}) {
  const { attributes } = item;
  const name = getIncidentName(item);
  const status = incidentStatusMap[attributes.status] ?? incidentStatusMap.Unconfirmed;
  const notifications = [
    attributes.call && "Call",
    attributes.sms && "SMS",
    attributes.email && "Email",
    attributes.push && "Push",
  ].filter((channel): channel is string => !!channel);

  // The timeline is only loaded for the incident that's being looked at, and by the incident's own team
  const timeline = useCachedPromise(
    async (id: string, team: string | undefined) => {
      const result = await apiFetch<{ data: IncidentTimelineItem[] }>(`${endpoints.incidents}/${id}/timeline`, {
        teamId: team,
      });
      return result.data;
    },
    [item.id, attributes.team_id || undefined],
    { execute: isSelected, onError: () => {} },
  );

  // A change or a refresh reloads the timeline as well as the lists, so the two never disagree
  const refresh = () => {
    onChanged();
    timeline.revalidate();
  };

  const timelineMarkdown = timeline.data
    ? formatTimeline(timeline.data, formatDateTime)
    : timeline.error
      ? `Couldn't load the timeline: ${getErrorMessage(timeline.error)}`
      : "";

  return (
    <List.Item
      id={item.id}
      icon={status}
      title={name}
      keywords={[attributes.cause ?? "", attributes.url ?? "", attributes.status, item.id]}
      detail={
        <List.Item.Detail
          isLoading={timeline.isLoading}
          markdown={timelineMarkdown ? `### Timeline\n\n${timelineMarkdown}` : undefined}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.TagList title="Status">
                <List.Item.Detail.Metadata.TagList.Item text={attributes.status} color={status.tintColor} />
              </List.Item.Detail.Metadata.TagList>
              {attributes.name && attributes.cause && (
                <List.Item.Detail.Metadata.Label title="Cause" text={attributes.cause} />
              )}
              {showTeam && attributes.team_name && (
                <List.Item.Detail.Metadata.Label title="Team" text={attributes.team_name} />
              )}
              {attributes.url && (
                <List.Item.Detail.Metadata.Link title="URL" text={attributes.url} target={attributes.url} />
              )}
              {attributes.http_method && (
                <List.Item.Detail.Metadata.Label title="HTTP Method" text={attributes.http_method.toUpperCase()} />
              )}
              {attributes.regions && attributes.regions.length > 0 && (
                <List.Item.Detail.Metadata.TagList title="Regions">
                  {attributes.regions.map((region) => (
                    <List.Item.Detail.Metadata.TagList.Item key={region} text={region.toUpperCase()} />
                  ))}
                </List.Item.Detail.Metadata.TagList>
              )}

              <List.Item.Detail.Metadata.Separator />

              <List.Item.Detail.Metadata.Label title="Started" text={formatDateTime(attributes.started_at)} />
              <List.Item.Detail.Metadata.Label title="Duration" text={getIncidentDuration(item)} />
              {attributes.acknowledged_at && (
                <List.Item.Detail.Metadata.Label
                  title="Acknowledged"
                  text={[formatDateTime(attributes.acknowledged_at), attributes.acknowledged_by?.name]
                    .filter(Boolean)
                    .join(" by ")}
                />
              )}
              {attributes.resolved_at && (
                <List.Item.Detail.Metadata.Label
                  title="Resolved"
                  text={[formatDateTime(attributes.resolved_at), attributes.resolved_by?.name]
                    .filter(Boolean)
                    .join(" by ")}
                />
              )}

              <List.Item.Detail.Metadata.Separator />

              {notifications.length > 0 ? (
                <List.Item.Detail.Metadata.TagList title="Notifications">
                  {notifications.map((channel) => (
                    <List.Item.Detail.Metadata.TagList.Item key={channel} text={channel} />
                  ))}
                </List.Item.Detail.Metadata.TagList>
              ) : (
                <List.Item.Detail.Metadata.Label title="Notifications" text="None" />
              )}

              {attributes.screenshot_url && (
                <List.Item.Detail.Metadata.Link
                  title="Screenshot"
                  text="View Screenshot"
                  target={attributes.screenshot_url}
                />
              )}
              {attributes.response_url && (
                <List.Item.Detail.Metadata.Link
                  title="Response Body"
                  text="View Response"
                  target={attributes.response_url}
                />
              )}
              {attributes.origin_url && (
                <List.Item.Detail.Metadata.Link title="Origin" text="View Origin" target={attributes.origin_url} />
              )}

              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label title="ID" text={item.id} />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {/* The first two actions only open or copy things. The ones that change the incident come after. */}
          <ActionPanel.Section>
            <ActionOpenInBetterStack resource="incidents" item={item} />
            {attributes.url && <Action.OpenInBrowser title="Open URL in Browser" url={attributes.url} />}
            <Action.CopyToClipboard title="Copy Incident ID" content={item.id} />
            {attributes.screenshot_url && (
              <>
                <Action.OpenInBrowser title="Open Screenshot in Browser" url={attributes.screenshot_url} />
                <ActionCopyScreenshotUrl url={attributes.screenshot_url} />
              </>
            )}
            {attributes.response_url && (
              <Action.OpenInBrowser title="View Response Body" url={attributes.response_url} />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <IncidentStateActions item={item} onChanged={refresh} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ListActions onChanged={refresh} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ActionDeleteIncident item={item} onDeleted={onChanged} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
