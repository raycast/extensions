import { Action, ActionPanel, Color, Detail, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchSnapshot } from "@/adapters";
import type { ComponentStatus, MonitoredSite, StatusSnapshot } from "@/types";
import {
  componentStatusColor,
  componentStatusLabel,
  componentStatusListIcon,
  indicatorListIcon,
} from "@/lib/status-colors";
import {
  buildUptimeDetailMarkdown,
  averageComponentUptime,
  resolveUptimePercent,
} from "@/lib/uptime-chart";
import { formatUptimePercent } from "@/lib/snapshot-text";

interface SiteDetailProps {
  site: MonitoredSite;
}

function buildIncidentMarkdown(
  incident: StatusSnapshot["incidents"][number],
): string {
  return `### ${incident.name}\n\n${incident.body ?? incident.status}`;
}

function buildIncidentUpdatesMarkdown(
  incident: StatusSnapshot["incidents"][number],
): string {
  if (!incident.updates?.length) {
    return buildIncidentMarkdown(incident);
  }

  return [
    `### ${incident.name}`,
    ...incident.updates.map(
      (update) =>
        `**${update.status}** · ${new Date(update.createdAt).toLocaleString()}\n\n${update.body}`,
    ),
  ].join("\n\n---\n\n");
}

function regionFilterSummary(
  filter: NonNullable<StatusSnapshot["regionFilter"]>,
): string | undefined {
  const parts: string[] = [];

  if (filter.hiddenIncidents > 0) {
    parts.push(
      `${filter.hiddenIncidents} incident${filter.hiddenIncidents === 1 ? "" : "s"} hidden`,
    );
  }
  if (filter.hiddenComponents > 0) {
    parts.push(
      `${filter.hiddenComponents} component${filter.hiddenComponents === 1 ? "" : "s"} hidden`,
    );
  }

  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function buildAffectedMembersMarkdown(
  members: NonNullable<ComponentStatus["members"]>,
): string {
  if (members.length === 0) {
    return "Nothing affected.";
  }

  return [
    `**Affected (${members.length})**`,
    ...members.map(
      (member) => `- ${member.name} — ${componentStatusLabel(member.status)}`,
    ),
  ].join("\n");
}

/** Region summary rows show a globe, the affected count, and the affected list. */
function componentRowView(
  component: ComponentStatus,
  uptimeMarkdown: string | undefined,
) {
  if (!component.members) {
    return {
      subtitle: undefined,
      icon: componentStatusListIcon(component.status),
      markdown: uptimeMarkdown,
    };
  }

  const affected = component.members.filter(
    (member) => member.status !== "operational",
  );

  return {
    subtitle: `${affected.length} of ${component.members.length} affected`,
    icon: {
      source: Icon.Globe,
      tintColor: componentStatusColor(component.status),
    },
    markdown: [uptimeMarkdown, buildAffectedMembersMarkdown(affected)]
      .filter(Boolean)
      .join("\n\n---\n\n"),
  };
}

/** Keeps status page order; ungrouped components go under "Components". */
function groupComponents(
  components: StatusSnapshot["components"],
): Map<string, StatusSnapshot["components"]> {
  const groups = new Map<string, StatusSnapshot["components"]>();

  for (const component of components) {
    const title = component.group ?? "Components";
    groups.set(title, [...(groups.get(title) ?? []), component]);
  }

  return groups;
}

function buildOverviewMarkdown(snapshot: StatusSnapshot): string {
  const overviewUptime =
    snapshot.uptimePercent ?? averageComponentUptime(snapshot.components);
  const uptimeMarkdown = buildUptimeDetailMarkdown(
    snapshot.historyDays,
    overviewUptime,
  );
  const incidentsMarkdown =
    snapshot.incidents.length > 0
      ? snapshot.incidents.map(buildIncidentMarkdown).join("\n\n---\n\n")
      : "No active incidents.";

  if (!uptimeMarkdown) {
    return incidentsMarkdown;
  }

  return `${uptimeMarkdown}\n\n---\n\n${incidentsMarkdown}`;
}

export function SiteDetail({ site }: SiteDetailProps) {
  const {
    data: snapshot,
    isLoading,
    error,
  } = useCachedPromise(
    async (monitored: MonitoredSite) =>
      fetchSnapshot({
        url: monitored.url,
        provider: monitored.provider,
        monitoredRegions: monitored.monitoredRegions,
      }),
    [site],
  );

  if (!snapshot) {
    return (
      <List isLoading={isLoading} navigationTitle={site.name}>
        <List.EmptyView
          title={error ? "Failed to load status" : "Loading status..."}
          description={
            error instanceof Error ? error.message : "Fetching the status page."
          }
        />
      </List>
    );
  }

  const openStatusPage = (
    <Action.OpenInBrowser url={snapshot.pageUrl} title="Open Status Page" />
  );
  const overviewIcon = snapshot.error
    ? { source: Icon.QuestionMark, tintColor: Color.SecondaryText }
    : indicatorListIcon(snapshot.indicator);
  const regionFilterNote = snapshot.regionFilter
    ? regionFilterSummary(snapshot.regionFilter)
    : undefined;
  const overviewSubtitle = [
    snapshot.error ?? `${snapshot.components.length} components`,
    regionFilterNote,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <List navigationTitle={snapshot.pageName} isShowingDetail>
      <List.Section title="Overview">
        <List.Item
          title={snapshot.overallDescription}
          subtitle={overviewSubtitle}
          icon={overviewIcon}
          detail={
            <List.Item.Detail
              markdown={buildOverviewMarkdown(snapshot)}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label
                    title="Status"
                    text={snapshot.overallDescription}
                  />
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Label
                    title="Uptime"
                    text={formatUptimePercent(snapshot.uptimePercent)}
                  />
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Label
                    title="Fetched"
                    text={new Date(snapshot.fetchedAt).toLocaleString()}
                  />
                  {snapshot.regionFilter && (
                    <>
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Label
                        title="Regions"
                        text={snapshot.regionFilter.monitored.join(", ")}
                      />
                      {regionFilterNote && (
                        <>
                          <List.Item.Detail.Metadata.Separator />
                          <List.Item.Detail.Metadata.Label
                            title="Region Filter"
                            text={regionFilterNote}
                          />
                        </>
                      )}
                    </>
                  )}
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={<ActionPanel>{openStatusPage}</ActionPanel>}
        />
      </List.Section>

      {snapshot.incidents.length > 0 && (
        <List.Section title="Active Incidents">
          {snapshot.incidents.map((incident) => (
            <List.Item
              key={incident.id}
              title={incident.name}
              subtitle={incident.status}
              icon={{ source: Icon.Warning, tintColor: Color.Yellow }}
              detail={
                <List.Item.Detail
                  markdown={buildIncidentMarkdown(incident)}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title="Status"
                        text={incident.status}
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  {openStatusPage}
                  <Action.Push
                    title="Show Incident"
                    icon={Icon.Eye}
                    target={
                      <Detail
                        navigationTitle={incident.name}
                        markdown={buildIncidentUpdatesMarkdown(incident)}
                        actions={<ActionPanel>{openStatusPage}</ActionPanel>}
                      />
                    }
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {[...groupComponents(snapshot.components)].map(([group, components]) => (
        <List.Section key={group} title={group}>
          {components.map((component) => {
            const uptime = resolveUptimePercent(
              component.historyDays,
              component.uptimePercent,
            );
            const uptimeMarkdown = buildUptimeDetailMarkdown(
              component.historyDays,
              component.uptimePercent,
            );
            const row = componentRowView(component, uptimeMarkdown);

            return (
              <List.Item
                key={component.id}
                title={component.name}
                subtitle={row.subtitle}
                icon={row.icon}
                accessories={
                  uptime !== null
                    ? [{ text: formatUptimePercent(uptime) }]
                    : undefined
                }
                detail={
                  <List.Item.Detail
                    markdown={row.markdown}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label
                          title="Name"
                          text={component.name}
                        />
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label
                          title="Status"
                          text={componentStatusLabel(component.status)}
                        />
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label
                          title="Uptime"
                          text={formatUptimePercent(uptime)}
                        />
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label
                          title="Fetched"
                          text={new Date(snapshot.fetchedAt).toLocaleString()}
                        />
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={<ActionPanel>{openStatusPage}</ActionPanel>}
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
