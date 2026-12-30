import type {
  AdapterFetchInput,
  ComponentStatusValue,
  DayStatus,
  StatusAdapter,
  StatusIncident,
  StatusSnapshot,
} from "@/types";
import { getOrigin, normalizeSiteUrl } from "@/lib/url";
import { fetchJson } from "@/lib/fetch-json";
import { buildDayHistory } from "@/lib/day-history";
import {
  averageComponentUptime,
  buildPageHistoryFromComponents,
  calcUptimePercent,
} from "@/lib/uptime-chart";
import {
  dayLevelFromUptimeDay,
  fetchStatuspageUptime,
  fetchStatusTimeline,
} from "@/adapters/statuspage/uptime";
import type {
  StatuspageSummary,
  StatuspageIncident,
  StatuspageStatusTimeline,
} from "@/adapters/statuspage/types";

function isActiveStatuspageIncident(incident: { status: string }): boolean {
  return incident.status !== "resolved" && incident.status !== "postmortem";
}

function resolveActiveIncidents(
  summaryIncidents: StatuspageSummary["incidents"],
  allIncidents: StatuspageIncident[],
): Array<
  StatuspageIncident | NonNullable<StatuspageSummary["incidents"]>[number]
> {
  const incidents = summaryIncidents ?? allIncidents;
  return incidents.filter(isActiveStatuspageIncident);
}

function mapIncidents(
  incidents: Array<
    StatuspageIncident | NonNullable<StatuspageSummary["incidents"]>[number]
  >,
): StatusIncident[] {
  return incidents.map((incident) => ({
    id: incident.id,
    name: incident.name,
    status: incident.status,
    impact: incident.impact,
    updatedAt: incident.updated_at,
    body: incident.incident_updates?.[0]?.body,
    updates: incident.incident_updates?.map((update) => ({
      status: update.status,
      body: update.body,
      createdAt: update.created_at,
    })),
    affectedComponentIds:
      incident.components?.map((c) => c.id) ??
      incident.incident_updates?.[0]?.affected_components?.map((c) => c.code),
  }));
}

const CLOUDFLARE_HOSTS = new Set([
  "cloudflarestatus.com",
  "www.cloudflarestatus.com",
]);

/** Cloudflare lists ~340 data centers in these groups; each becomes one row. */
const CLOUDFLARE_LOCATION_GROUPS = new Set([
  "Africa",
  "Asia",
  "Europe",
  "Latin America & the Caribbean",
  "Middle East",
  "North America",
  "Oceania",
]);

const COMPONENT_STATUS_SEVERITY: Partial<Record<string, number>> = {
  operational: 0,
  under_maintenance: 1,
  degraded_performance: 2,
  partial_outage: 3,
  major_outage: 4,
} satisfies Record<ComponentStatusValue, number>;

/**
 * Single locations go down routinely, so only a majority makes an outage.
 * Maintenance is planned and does not count as down.
 */
function regionStatus(
  members: StatuspageSummary["components"],
): ComponentStatusValue {
  const affected = members.filter((c) => c.status !== "operational");
  const down = affected.filter((c) => c.status !== "under_maintenance");

  if (down.length > 0) {
    return down.length * 2 > members.length
      ? "major_outage"
      : "degraded_performance";
  }
  return affected.length > 0 ? "under_maintenance" : "operational";
}

/** Component id → name of the group it belongs to. */
function componentGroups(
  components: StatuspageSummary["components"],
): Map<string, string> {
  const groupNames = new Map(
    components.filter((c) => c.group).map((c) => [c.id, c.name]),
  );
  const groups = new Map<string, string>();

  for (const component of components) {
    const group = component.group_id && groupNames.get(component.group_id);
    if (group) {
      groups.set(component.id, group);
    }
  }

  return groups;
}

/** Splits Cloudflare data centers out of the services, by continent group. */
function splitLocations(
  components: StatuspageSummary["components"],
  groups: Map<string, string>,
  isCloudflare: boolean,
): {
  services: StatuspageSummary["components"];
  locations: Map<string, StatuspageSummary["components"]>;
} {
  const services: StatuspageSummary["components"] = [];
  const locations = new Map<string, StatuspageSummary["components"]>();

  for (const component of components) {
    const group = groups.get(component.id);
    if (!isCloudflare || !group || !CLOUDFLARE_LOCATION_GROUPS.has(group)) {
      services.push(component);
      continue;
    }

    const members = locations.get(group) ?? [];
    members.push(component);
    locations.set(group, members);
  }

  return { services, locations };
}

function impactToLevel(impact: string): DayStatus["level"] {
  switch (impact) {
    case "none":
      return "operational";
    case "minor":
      return "degraded";
    case "major":
      return "partial";
    case "critical":
      return "major";
    default:
      return "degraded";
  }
}

function incidentAffectsComponent(
  incident: StatuspageIncident,
  componentId: string,
): boolean {
  if (incident.components?.some((c) => c.id === componentId)) {
    return true;
  }

  return (
    incident.incident_updates?.some((update) =>
      update.affected_components?.some((c) => c.code === componentId),
    ) ?? false
  );
}

/** The timeline covers every day, so days without incidents are operational. */
function buildHistoryFromTimeline(
  timeline: StatuspageStatusTimeline["result"]["days"],
  componentIds: string[],
): DayStatus[] {
  return buildDayHistory(
    timeline.flatMap((day) => {
      const start = new Date(`${day.date}T00:00:00`);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);

      return day.incidents
        .filter((incident) =>
          incident.component_ids.some((id) => componentIds.includes(id)),
        )
        .map((incident) => ({
          start,
          end,
          level: impactToLevel(incident.impact),
        }));
    }),
  );
}

/**
 * Last fallback: incidents.json holds only recent incidents, so days without
 * one stay unknown.
 */
function buildHistoryFromIncidents(
  incidents: StatuspageIncident[],
): DayStatus[] {
  return buildDayHistory(
    incidents.map((incident) => ({
      start: new Date(incident.created_at),
      end: incident.resolved_at ? new Date(incident.resolved_at) : new Date(),
      level: impactToLevel(incident.impact),
    })),
    { baseLevel: "unknown" },
  );
}

export const statuspageAdapter: StatusAdapter = {
  async detect(siteUrl: string): Promise<boolean> {
    const origin = getOrigin(normalizeSiteUrl(siteUrl));
    await fetchJson<StatuspageSummary>(`${origin}/api/v2/summary.json`);
    return true;
  },

  async fetchSnapshot(input: AdapterFetchInput): Promise<StatusSnapshot> {
    const normalized = normalizeSiteUrl(input.url);
    const origin = getOrigin(normalized);
    const fetchedAt = new Date().toISOString();

    const [summary, allIncidents] = await Promise.all([
      fetchJson<StatuspageSummary>(`${origin}/api/v2/summary.json`),
      input.includeHistory
        ? fetchJson<{ incidents: StatuspageIncident[] }>(
            `${origin}/api/v2/incidents.json`,
          ).catch(() => null)
        : null,
    ]);

    const status = {
      pageName: summary.page.name,
      pageUrl: summary.page.url || normalized,
      overallDescription: summary.status.description,
      indicator: summary.status.indicator,
      incidents: mapIncidents(
        resolveActiveIncidents(
          summary.incidents,
          allIncidents?.incidents ?? [],
        ),
      ),
      fetchedAt,
    };

    if (!input.includeHistory) {
      return { ...status, components: [] };
    }

    const groups = componentGroups(summary.components ?? []);
    const { services, locations } = splitLocations(
      (summary.components ?? []).filter((c) => !c.group),
      groups,
      CLOUDFLARE_HOSTS.has(new URL(normalized).hostname),
    );

    const uptime = await fetchStatuspageUptime(
      origin,
      services.map((c) => c.id),
    );
    const timeline =
      uptime.size === 0 ? await fetchStatusTimeline(origin) : null;
    const incidents = allIncidents?.incidents ?? [];
    const historyFor = (componentIds: string[]) =>
      timeline
        ? buildHistoryFromTimeline(timeline, componentIds)
        : buildHistoryFromIncidents(
            incidents.filter((incident) =>
              componentIds.some((id) => incidentAffectsComponent(incident, id)),
            ),
          );

    const serviceComponents = services.map((c) => {
      const componentUptime = uptime.get(c.id);

      return {
        id: c.id,
        name: c.name,
        status: c.status,
        group: groups.get(c.id),
        uptimePercent: componentUptime?.uptimePercent,
        historyDays: componentUptime
          ? componentUptime.days.map((day) => ({
              date: day.date.slice(0, 10),
              level: dayLevelFromUptimeDay(day),
            }))
          : historyFor([c.id]),
      };
    });

    const regionComponents = [...locations].map(([region, members]) => ({
      id: `region:${region}`,
      name: region,
      status: regionStatus(members),
      members: members
        .map(({ name, status }) => ({ name, status }))
        .sort(
          (a, b) =>
            (COMPONENT_STATUS_SEVERITY[b.status] ?? 0) -
            (COMPONENT_STATUS_SEVERITY[a.status] ?? 0),
        ),
      group: "Regions",
      historyDays: historyFor(members.map((c) => c.id)),
    }));

    const components = [...serviceComponents, ...regionComponents];
    const pageHistoryDays = buildPageHistoryFromComponents(components);
    const uptimePercent =
      averageComponentUptime(components) ??
      (pageHistoryDays.length > 0
        ? calcUptimePercent(pageHistoryDays)
        : undefined);

    return {
      ...status,
      components,
      historyDays:
        pageHistoryDays.length > 0
          ? pageHistoryDays
          : buildHistoryFromIncidents(incidents),
      uptimePercent,
    };
  },
};
