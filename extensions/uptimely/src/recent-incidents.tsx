import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";

import { dashboardUrl, getClient, showApiErrorToast } from "./lib/raycast";
import { describeError, type IncidentSummary } from "./lib/uptimely-client";

type Filter = "all" | "active";

function stateColor(incident: { state: { color: string | null; is_resolved: boolean } }): Color.ColorLike {
  if (incident.state.color && /^#[0-9a-f]{6}$/i.test(incident.state.color)) return incident.state.color;
  return incident.state.is_resolved ? Color.Green : Color.Red;
}

function incidentTitle(incident: IncidentSummary): string {
  return incident.number ? `#${incident.number} ${incident.title}` : incident.title;
}

function IncidentDetail(props: { incident: IncidentSummary }) {
  const { data, isLoading } = useCachedPromise((id: string) => getClient().getIncident(id), [props.incident.id], {
    onError: (error) => showApiErrorToast(error, "Could not load incident"),
  });
  const incident = data ?? props.incident;
  const lines = [`# ${incidentTitle(incident)}`];
  if (incident.description) lines.push("", incident.description);
  if (data) {
    lines.push("", "## Timeline");
    for (const entry of data.state_timeline) {
      lines.push(`- **${entry.state.name}** — ${new Date(entry.created_at).toLocaleString()}`);
    }
  }
  const link = dashboardUrl({ incidentId: incident.id });

  return (
    <Detail
      navigationTitle={incident.number ? `Incident #${incident.number}` : "Incident"}
      isLoading={isLoading}
      markdown={lines.join("\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="State">
            <Detail.Metadata.TagList.Item text={incident.state.name} color={stateColor(incident)} />
          </Detail.Metadata.TagList>
          {incident.severity && (
            <Detail.Metadata.TagList title="Severity">
              <Detail.Metadata.TagList.Item
                text={incident.severity.name}
                color={incident.severity.color ?? Color.SecondaryText}
              />
            </Detail.Metadata.TagList>
          )}
          {data && data.monitors.length > 0 && (
            <Detail.Metadata.TagList title="Monitors">
              {data.monitors.map((monitor) => (
                <Detail.Metadata.TagList.Item key={monitor.id} text={monitor.name} />
              ))}
            </Detail.Metadata.TagList>
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Declared" text={new Date(incident.created_at).toLocaleString()} />
          <Detail.Metadata.Label title="Updated" text={new Date(incident.updated_at).toLocaleString()} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Uptimely" url={link} />
          <Action.CopyToClipboard title="Copy Uptimely Link" content={link} shortcut={Keyboard.Shortcut.Common.Copy} />
        </ActionPanel>
      }
    />
  );
}

export default function RecentIncidents() {
  const [filter, setFilter] = useState<Filter>("all");
  const [searchText, setSearchText] = useState("");
  const { data, isLoading, error, pagination, revalidate } = useCachedPromise(
    (activeOnly: boolean) => async (options: { page: number; cursor?: string }) => {
      const page = await getClient().listIncidents({ limit: 25, after: options.cursor, activeOnly });
      return { data: page.data, hasMore: page.has_more, cursor: page.next_cursor ?? undefined };
    },
    [filter === "active"],
    { keepPreviousData: true, onError: (error) => showApiErrorToast(error, "Could not load incidents") },
  );

  if (error && !data) {
    return (
      <List searchBarPlaceholder="Filter incidents by title">
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could not load incidents"
          description={describeError(error)}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Filter incidents by title"
      filtering
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        <List.Dropdown tooltip="Which incidents" value={filter} onChange={(value) => setFilter(value as Filter)}>
          <List.Dropdown.Item title="All Incidents" value="all" />
          <List.Dropdown.Item title="Unresolved Only" value="active" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.CheckCircle}
        title={searchText ? "No matching incidents" : filter === "active" ? "No open incidents" : "No incidents yet"}
        description={
          searchText
            ? "Only the incidents loaded so far are searched."
            : filter === "active"
              ? "Everything is resolved."
              : undefined
        }
      />
      {(data ?? []).map((incident) => {
        const link = dashboardUrl({ incidentId: incident.id });
        return (
          <List.Item
            key={incident.id}
            icon={{
              source: incident.state.is_resolved ? Icon.CheckCircle : Icon.ExclamationMark,
              tintColor: stateColor(incident),
            }}
            title={incidentTitle(incident)}
            subtitle={incident.severity?.name}
            accessories={[
              { tag: { value: incident.state.name, color: stateColor(incident) } },
              { date: new Date(incident.created_at), tooltip: "Declared" },
            ]}
            actions={
              <ActionPanel>
                <Action.Push title="Show Details" icon={Icon.Sidebar} target={<IncidentDetail incident={incident} />} />
                <Action.OpenInBrowser title="Open in Uptimely" url={link} />
                <Action.CopyToClipboard
                  title="Copy Uptimely Link"
                  content={link}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
