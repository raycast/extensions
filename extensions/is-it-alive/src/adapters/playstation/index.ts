import type {
  ComponentStatusValue,
  FetchSnapshotInput,
  StatusAdapter,
  StatusIncident,
  StatusSnapshot,
} from "@/types";
import type {
  PlayStationCountry,
  PlayStationRegionResponse,
  PlayStationStatus,
  PlayStationStatusType,
} from "@/adapters/playstation/types";
import { fetchJson } from "@/lib/fetch-json";
import {
  componentStatusToIndicator,
  worstComponentStatus,
  worstIndicator,
} from "@/lib/indicator";
import { overallDescription } from "@/lib/snapshot-text";
import { normalizeSiteUrl } from "@/lib/url";

const PLAYSTATION_HOST = "status.playstation.com";
const PLAYSTATION_ORIGIN = `https://${PLAYSTATION_HOST}`;
/** Americas, Europe with Oceania and the Middle East, Asia. */
const REGIONS = ["SCEA", "SCEE", "SCEJA"];
const DEFAULT_LOCALE = "en-US";

function localeFromUrl(siteUrl: string): string {
  const match = new URL(normalizeSiteUrl(siteUrl)).pathname.match(
    /^\/([a-z]{2,4}(?:-[a-z]+)?)-([a-z]{2})(?:\/|$)/i,
  );
  return match
    ? `${match[1].toLowerCase()}-${match[2].toUpperCase()}`
    : DEFAULT_LOCALE;
}

async function fetchCountry(countryCode: string): Promise<PlayStationCountry> {
  for (const region of REGIONS) {
    const { countries } = await fetchJson<PlayStationRegionResponse>(
      `${PLAYSTATION_ORIGIN}/data/statuses/region/${region}.json`,
    );
    const country = countries.find((c) => c.countryCode === countryCode);
    if (country) {
      return country;
    }
  }

  throw new Error(`PlayStation has no status for the country ${countryCode}`);
}

function statusTypeToComponentStatus(
  type: PlayStationStatusType,
): ComponentStatusValue {
  switch (type) {
    case "Outage":
      return "major_outage";
    case "Degraded":
      return "degraded_performance";
    case "Maintenance":
      return "under_maintenance";
  }
}

function hasStarted(status: PlayStationStatus): boolean {
  return new Date(status.startDate).getTime() <= Date.now();
}

export const playstationAdapter: StatusAdapter = {
  async detect(siteUrl: string): Promise<boolean> {
    return new URL(normalizeSiteUrl(siteUrl)).hostname === PLAYSTATION_HOST;
  },

  async fetchSnapshot(input: FetchSnapshotInput): Promise<StatusSnapshot> {
    const fetchedAt = new Date().toISOString();
    const locale = localeFromUrl(input.url);
    const country = await fetchCountry(locale.slice(-2));

    const toIncident = (
      status: PlayStationStatus,
      name: string,
      affectedComponentIds: string[],
    ): StatusIncident => {
      const messages = status.message?.messages ?? {};
      return {
        id: `${name}:${status.statusId}`,
        name: `${name}: ${status.statusType}`,
        status: "ongoing",
        impact: componentStatusToIndicator(
          statusTypeToComponentStatus(status.statusType),
        ),
        updatedAt: status.modifiedDate,
        body: messages[locale] ?? Object.values(messages)[0],
        affectedComponentIds,
      };
    };

    const services = country.services.map((service) => ({
      ...service,
      status: service.status.filter(hasStarted),
    }));
    // The country also repeats the problems of its services.
    const serviceStatusIds = new Set(
      services.flatMap(({ status }) => status.map(({ statusId }) => statusId)),
    );
    const countryStatuses = country.status.filter(
      (status) => hasStarted(status) && !serviceStatusIds.has(status.statusId),
    );

    const incidents = [
      ...countryStatuses.map((status) =>
        toIncident(
          status,
          "PlayStation Network",
          services.map((service) => service.serviceId),
        ),
      ),
      ...services.flatMap((service) =>
        service.status.map((status) =>
          toIncident(status, service.serviceName, [service.serviceId]),
        ),
      ),
    ];

    const components = services.map((service) => ({
      id: service.serviceId,
      name: service.serviceName,
      status: worstComponentStatus(
        [...countryStatuses, ...service.status].map((status) =>
          statusTypeToComponentStatus(status.statusType),
        ),
      ),
    }));
    const indicator = worstIndicator(
      components.map((component) =>
        componentStatusToIndicator(component.status),
      ),
    );

    return {
      pageName: `PlayStation Network (${country.countryName})`,
      pageUrl: `${PLAYSTATION_ORIGIN}/${locale}`,
      overallDescription: overallDescription(indicator, incidents.length),
      indicator,
      components,
      incidents,
      fetchedAt,
    };
  },
};
