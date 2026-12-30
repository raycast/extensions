import type {
  ComponentStatusValue,
  StatusAdapter,
  StatusSnapshot,
} from "@/types";
import type {
  AppleEvent,
  AppleStatusResponse,
  AppleStatusType,
} from "@/adapters/apple/types";
import {
  componentStatusToIndicator,
  worstComponentStatus,
  worstIndicator,
} from "@/lib/indicator";
import { overallDescription } from "@/lib/snapshot-text";
import { normalizeSiteUrl } from "@/lib/url";

const APPLE_HOSTS = new Set(["apple.com", "www.apple.com"]);
const STATUS_PATH = "/support/systemstatus";
const STATUS_PAGE = `https://www.apple.com${STATUS_PATH}`;
const STATUS_DATA = `${STATUS_PAGE}/data/system_status_en_US.js`;

function statusTypeToComponentStatus(
  type: AppleStatusType,
): ComponentStatusValue {
  switch (type) {
    case "Outage":
      return "major_outage";
    case "Issue":
    case "Performance":
      return "degraded_performance";
    case "Maintenance":
      return "under_maintenance";
  }
}

/** Apple does not always update `eventStatus` when planned work starts or ends. */
function isActive(event: AppleEvent): boolean {
  if (event.eventStatus === "resolved" || event.eventStatus === "completed") {
    return false;
  }

  const now = Date.now();
  return (
    event.epochStartDate <= now &&
    (!event.epochEndDate || event.epochEndDate > now)
  );
}

export const appleAdapter: StatusAdapter = {
  async detect(siteUrl: string): Promise<boolean> {
    const url = new URL(normalizeSiteUrl(siteUrl));
    // Localized pages put the country first: /uk/support/systemstatus.
    return APPLE_HOSTS.has(url.hostname) && url.pathname.includes(STATUS_PATH);
  },

  async fetchSnapshot(): Promise<StatusSnapshot> {
    const fetchedAt = new Date().toISOString();

    // Apple serves this JSON as text/javascript, which fetchJson rejects.
    const response = await fetch(STATUS_DATA);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as AppleStatusResponse;

    const page = { pageName: "Apple", pageUrl: STATUS_PAGE, fetchedAt };
    if (data.drpost) {
      return {
        ...page,
        overallDescription: data.drMessage ?? overallDescription("critical", 0),
        indicator: "critical",
        components: [],
        incidents: [],
      };
    }

    const services = data.services.map((service) => ({
      name: service.serviceName,
      events: service.events.filter(isActive).map((event) => ({
        ...event,
        status: statusTypeToComponentStatus(event.statusType),
      })),
    }));

    const incidents = services.flatMap(({ name, events }) =>
      events.map((event) => ({
        id: `${name}:${event.messageId}`,
        name: `${name}: ${event.statusType}`,
        status: "ongoing",
        impact: componentStatusToIndicator(event.status),
        updatedAt: new Date(event.epochStartDate).toISOString(),
        body: [event.message, event.usersAffected].filter(Boolean).join("\n\n"),
        affectedComponentIds: [name],
      })),
    );
    const indicator = worstIndicator(incidents.map(({ impact }) => impact));

    return {
      ...page,
      overallDescription: overallDescription(indicator, incidents.length),
      indicator,
      components: services.map(({ name, events }) => ({
        id: name,
        name,
        status: worstComponentStatus(events.map(({ status }) => status)),
      })),
      incidents,
    };
  },
};
