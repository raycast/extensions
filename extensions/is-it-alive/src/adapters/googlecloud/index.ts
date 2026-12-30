import type {
  ComponentStatus,
  ComponentStatusValue,
  DayStatus,
  FetchSnapshotInput,
  StatusAdapter,
  StatusIncident,
  StatusIndicator,
  StatusSnapshot,
} from "@/types";
import { normalizeSiteUrl } from "@/lib/url";
import { fetchJson } from "@/lib/fetch-json";
import { overallDescription } from "@/lib/snapshot-text";
import { buildDayHistory, HISTORY_DAYS } from "@/lib/day-history";
import { worstIndicator } from "@/lib/indicator";
import { buildPageHistoryFromComponents } from "@/lib/uptime-chart";
import type {
  GoogleCloudIncident,
  GoogleCloudProduct,
  GoogleCloudProductsResponse,
} from "@/adapters/googlecloud/types";

interface GoogleDashboard {
  name: string;
  baseUrl: string;
  /** Lists products without recent incidents too. */
  listsAllProducts: boolean;
  /** `SERVICE_INFORMATION` entries are announcements, not problems. */
  ignoresNotices: boolean;
}

const GOOGLE_CLOUD: GoogleDashboard = {
  name: "Google Cloud",
  baseUrl: "https://status.cloud.google.com",
  listsAllProducts: false,
  ignoresNotices: false,
};

/** Google runs the same dashboard, with the same JSON feeds, on each of these. */
const DASHBOARDS: readonly GoogleDashboard[] = [
  GOOGLE_CLOUD,
  {
    name: "Google Workspace",
    baseUrl: "https://www.google.com/appsstatus/dashboard",
    listsAllProducts: true,
    ignoresNotices: false,
  },
  {
    name: "Google Search",
    baseUrl: "https://status.search.google.com",
    listsAllProducts: true,
    // Search posts its ranking updates as notices that last for weeks.
    ignoresNotices: true,
  },
];

function dashboardFor(siteUrl: string): GoogleDashboard | undefined {
  const normalized = normalizeSiteUrl(siteUrl).replace(/^http:/, "https:");
  return DASHBOARDS.find(
    ({ baseUrl }) =>
      normalized === baseUrl || normalized.startsWith(`${baseUrl}/`),
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * The Cloud dashboard has no per-product URLs, so we support a path convention:
 * status.cloud.google.com/products/vertex-gemini-api (product title slug,
 * matched loosely against products.json). The bare domain covers all of
 * Google Cloud.
 */
function productQueryFromUrl(siteUrl: string): string | null {
  const url = new URL(normalizeSiteUrl(siteUrl));
  const match = url.pathname.match(/^\/products\/([^/]+)/);
  return match ? slugify(decodeURIComponent(match[1])) : null;
}

function matchProducts(
  products: GoogleCloudProduct[],
  querySlug: string,
): GoogleCloudProduct[] {
  const exact = products.filter(
    (product) => slugify(product.title) === querySlug,
  );
  if (exact.length > 0) {
    return exact;
  }

  return products.filter((product) =>
    slugify(product.title).includes(querySlug),
  );
}

function isActive(incident: GoogleCloudIncident): boolean {
  return !incident.end;
}

function impactToComponentStatus(
  statusImpact: string | undefined,
): ComponentStatusValue {
  switch (statusImpact) {
    case "SERVICE_OUTAGE":
      return "major_outage";
    case "SERVICE_DISRUPTION":
      return "partial_outage";
    default:
      return "degraded_performance";
  }
}

function impactToDayLevel(
  statusImpact: string | undefined,
): DayStatus["level"] {
  switch (statusImpact) {
    case "SERVICE_OUTAGE":
      return "major";
    case "SERVICE_DISRUPTION":
      return "partial";
    default:
      return "degraded";
  }
}

function impactToIndicator(statusImpact: string | undefined): StatusIndicator {
  switch (statusImpact) {
    case "SERVICE_OUTAGE":
      return "critical";
    case "SERVICE_DISRUPTION":
      return "major";
    default:
      return "minor";
  }
}

function impactToIncidentImpact(
  statusImpact: string | undefined,
): StatusIndicator {
  switch (statusImpact) {
    case "SERVICE_OUTAGE":
      return "critical";
    case "SERVICE_DISRUPTION":
      return "major";
    default:
      return "minor";
  }
}

function affectsProduct(
  incident: GoogleCloudIncident,
  productId: string,
): boolean {
  return (incident.affected_products ?? []).some(
    (product) => product.id === productId,
  );
}

function buildProductHistory(
  productId: string,
  incidents: GoogleCloudIncident[],
): DayStatus[] {
  return buildDayHistory(
    incidents
      .filter((incident) => affectsProduct(incident, productId))
      .map((incident) => ({
        start: new Date(incident.begin),
        end: incident.end ? new Date(incident.end) : new Date(),
        level: impactToDayLevel(incident.status_impact),
      })),
  );
}

function componentStatusFor(
  productId: string,
  activeIncidents: GoogleCloudIncident[],
): ComponentStatusValue {
  const affecting = activeIncidents.filter((incident) =>
    affectsProduct(incident, productId),
  );
  if (affecting.length === 0) {
    return "operational";
  }

  let worst: ComponentStatusValue = "degraded_performance";
  for (const incident of affecting) {
    const status = impactToComponentStatus(incident.status_impact);
    if (status === "major_outage") {
      return "major_outage";
    }
    if (status === "partial_outage") {
      worst = "partial_outage";
    }
  }
  return worst;
}

function mapIncidents(incidents: GoogleCloudIncident[]): StatusIncident[] {
  return incidents.map((incident) => ({
    id: incident.id,
    name: incident.external_desc ?? "Google incident",
    status: "investigating",
    impact: impactToIncidentImpact(incident.status_impact),
    updatedAt:
      incident.most_recent_update?.when ?? incident.modified ?? incident.begin,
    body: incident.most_recent_update?.text,
    affectedComponentIds: (incident.affected_products ?? []).map(
      (product) => product.id,
    ),
  }));
}

export const googleCloudAdapter: StatusAdapter = {
  async detect(siteUrl: string): Promise<boolean> {
    return dashboardFor(siteUrl) !== undefined;
  },

  async fetchSnapshot(input: FetchSnapshotInput): Promise<StatusSnapshot> {
    const fetchedAt = new Date().toISOString();
    const pageUrl = normalizeSiteUrl(input.url);

    const dashboard = dashboardFor(input.url) ?? GOOGLE_CLOUD;
    const querySlug =
      dashboard === GOOGLE_CLOUD ? productQueryFromUrl(input.url) : null;

    const [incidents, productsResponse] = await Promise.all([
      fetchJson<GoogleCloudIncident[]>(`${dashboard.baseUrl}/incidents.json`),
      fetchJson<GoogleCloudProductsResponse>(
        `${dashboard.baseUrl}/products.json`,
      ),
    ]);

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - HISTORY_DAYS);
    const recentIncidents = incidents.filter(
      (incident) =>
        !(
          dashboard.ignoresNotices &&
          incident.status_impact === "SERVICE_INFORMATION"
        ) &&
        (isActive(incident) ||
          new Date(incident.end ?? incident.begin) >= cutoff),
    );

    let selectedProducts: GoogleCloudProduct[];
    let pageName: string;

    if (querySlug) {
      selectedProducts = matchProducts(
        productsResponse.products ?? [],
        querySlug,
      );
      if (selectedProducts.length === 0) {
        throw new Error(
          `No Google Cloud product matches "${querySlug}". Check the product name on status.cloud.google.com.`,
        );
      }
      pageName =
        selectedProducts.length === 1
          ? selectedProducts[0].title
          : `Google Cloud (${selectedProducts.length} products)`;
    } else if (dashboard.listsAllProducts) {
      selectedProducts = productsResponse.products ?? [];
      pageName = dashboard.name;
    } else {
      // Whole-cloud view: only show products that had incidents recently,
      // since listing all ~200 products as operational adds no signal.
      const affectedIds = new Set(
        recentIncidents.flatMap((incident) =>
          (incident.affected_products ?? []).map((product) => product.id),
        ),
      );
      selectedProducts = (productsResponse.products ?? []).filter((product) =>
        affectedIds.has(product.id),
      );
      pageName = dashboard.name;
    }

    const selectedIds = new Set(selectedProducts.map((product) => product.id));
    const relevantIncidents = recentIncidents.filter((incident) =>
      (incident.affected_products ?? []).some((product) =>
        selectedIds.has(product.id),
      ),
    );
    const activeIncidents = relevantIncidents.filter(isActive);

    const components: ComponentStatus[] = selectedProducts.map((product) => ({
      id: product.id,
      name: product.title,
      status: componentStatusFor(product.id, activeIncidents),
      historyDays: buildProductHistory(product.id, relevantIncidents),
    }));

    const mappedIncidents = mapIncidents(activeIncidents);
    const indicator = worstIndicator(
      activeIncidents.map((incident) =>
        impactToIndicator(incident.status_impact),
      ),
    );

    return {
      pageName,
      pageUrl,
      overallDescription: overallDescription(indicator, mappedIncidents.length),
      indicator,
      components,
      incidents: mappedIncidents,
      historyDays: buildPageHistoryFromComponents(components),
      fetchedAt,
    };
  },
};
