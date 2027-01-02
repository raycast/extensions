import type {
  ComponentStatusValue,
  DayStatus,
  StatusAdapter,
  StatusIncident,
  StatusIndicator,
  StatusSnapshot,
} from "@/types";
import { normalizeSiteUrl } from "@/lib/url";
import { worstIndicator } from "@/lib/indicator";
import { regionsOfComponents } from "@/lib/region-catalog";
import { overallDescription } from "@/lib/snapshot-text";
import {
  averageComponentUptime,
  buildPageHistoryFromComponents,
} from "@/lib/uptime-chart";
import type {
  RailwayStatusResponse,
  RailwayComponent,
  RailwayDayStatus,
  RailwayImpact,
} from "@/adapters/railway/types";

type RailwayIncident = RailwayStatusResponse["activeIncidents"][number];

const RAILWAY_API = "https://status.railway.com/api/status";
const RAILWAY_PAGE = "https://status.railway.com";

const IMPACT_SEVERITY: Record<RailwayImpact, number> = {
  OPERATIONAL: 0,
  DEGRADED_PERFORMANCE: 1,
  PARTIAL_OUTAGE: 2,
  MAJOR_OUTAGE: 3,
};

function railwayDayToLevel(status: RailwayDayStatus): DayStatus["level"] {
  switch (status) {
    case "operational":
      return "operational";
    case "degraded":
      return "degraded";
    case "partial":
      return "partial";
    case "major":
      return "major";
    case "maintenance":
    case "none":
      return "unknown";
  }
}

function impactToComponentStatus(impact: RailwayImpact): ComponentStatusValue {
  switch (impact) {
    case "OPERATIONAL":
      return "operational";
    case "DEGRADED_PERFORMANCE":
      return "degraded_performance";
    case "PARTIAL_OUTAGE":
      return "partial_outage";
    case "MAJOR_OUTAGE":
      return "major_outage";
  }
}

function impactToIndicator(impact: RailwayImpact): StatusIndicator {
  switch (impact) {
    case "OPERATIONAL":
      return "none";
    case "DEGRADED_PERFORMANCE":
      return "minor";
    case "PARTIAL_OUTAGE":
      return "major";
    case "MAJOR_OUTAGE":
      return "critical";
  }
}

function worstImpact(impacts: RailwayImpact[]): RailwayImpact {
  return impacts.reduce<RailwayImpact>(
    (worst, impact) =>
      IMPACT_SEVERITY[impact] > IMPACT_SEVERITY[worst] ? impact : worst,
    "OPERATIONAL",
  );
}

function flattenComponents(
  entries: RailwayStatusResponse["entries"],
): Array<RailwayComponent & { group?: string; regions?: string[] }> {
  return entries.flatMap((entry) => {
    switch (entry.type) {
      case "component":
        return [entry.data];
      case "group":
        return entry.data.components.map((component) => ({
          ...component,
          group: entry.data.name,
          regions: regionsOfComponents("railway", [
            { name: component.name, groupName: entry.data.name },
          ]),
        }));
    }
  });
}

function buildComponentHistory(component: RailwayComponent): DayStatus[] {
  const today = new Date().toISOString().slice(0, 10);
  return (component.months ?? [])
    .flatMap((month) => month.days ?? [])
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((d) => d.date <= today && d.status !== "none")
    .slice(-90)
    .map((d) => ({ date: d.date, level: railwayDayToLevel(d.status) }));
}

/** An active incident is at least minor, even without component impacts. */
function incidentIndicator(incident: RailwayIncident): StatusIndicator {
  const impacts = incident.components?.map((c) => c.impact) ?? [];
  return worstIndicator(["minor", impactToIndicator(worstImpact(impacts))]);
}

function liveComponentImpacts(
  incidents: RailwayIncident[],
): Map<string, RailwayImpact> {
  const impacts = new Map<string, RailwayImpact>();

  for (const incident of incidents) {
    for (const component of incident.components ?? []) {
      const existing = impacts.get(component.id) ?? "OPERATIONAL";
      impacts.set(component.id, worstImpact([existing, component.impact]));
    }
  }

  return impacts;
}

function mapActiveIncidents(incidents: RailwayIncident[]): StatusIncident[] {
  return incidents.map((incident) => ({
    id: incident.id,
    name: incident.title,
    status: incident.status.toLowerCase(),
    impact: incidentIndicator(incident),
    updatedAt: incident.createdAt,
    body: incident.updates?.[0]?.message,
    updates: incident.updates?.map((update) => ({
      status: update.status.toLowerCase(),
      body: update.message,
      createdAt: update.createdAt,
    })),
    affectedComponentIds: incident.components?.map((c) => c.id),
    regions: regionsOfComponents("railway", incident.components ?? []),
  }));
}

export const railwayAdapter: StatusAdapter = {
  async detect(siteUrl: string): Promise<boolean> {
    const host = new URL(normalizeSiteUrl(siteUrl)).hostname;
    return host === "status.railway.app" || host === "status.railway.com";
  },

  async fetchSnapshot(): Promise<StatusSnapshot> {
    const fetchedAt = new Date().toISOString();

    const response = await fetch(RAILWAY_API, {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as RailwayStatusResponse;
    const liveImpacts = liveComponentImpacts(data.activeIncidents);

    const mappedComponents = flattenComponents(data.entries).map(
      (component) => {
        const uptime = component.uptimePercentage?.replace("%", "");

        return {
          id: component.id,
          name: component.name,
          group: component.group,
          regions: component.regions,
          status: impactToComponentStatus(
            liveImpacts.get(component.id) ?? "OPERATIONAL",
          ),
          uptimePercent: uptime ? parseFloat(uptime) : undefined,
          historyDays: buildComponentHistory(component),
        };
      },
    );

    const incidents = mapActiveIncidents(data.activeIncidents);
    const indicator = worstIndicator(
      data.activeIncidents.map(incidentIndicator),
    );
    const uptimePercent = averageComponentUptime(mappedComponents);

    return {
      pageName: "Railway",
      pageUrl: RAILWAY_PAGE,
      overallDescription: overallDescription(indicator, incidents.length),
      indicator,
      components: mappedComponents,
      incidents,
      historyDays: buildPageHistoryFromComponents(mappedComponents),
      uptimePercent,
      fetchedAt,
    };
  },
};
