import { getPreferenceValues } from "@raycast/api";
import { z } from "zod";
import {
  ComponentImpact,
  incidentResponseSchema,
  IncidentStatus,
  listIncidentsSchema,
  listMonitorsSchema,
  listPagesSchema,
  listStatusReportsSchema,
  pageComponentResponseSchema,
  pageContentSchema,
  statusReportResponseSchema,
  StatusReportStatus,
} from "./schema";

const API_URL = "https://api.openstatus.dev/rpc";
const DASHBOARD_URL = "https://app.openstatus.dev";
/** Maximum page size the API accepts */
const PAGE_SIZE = 100;

type Method =
  | `openstatus.monitor.v1.MonitorService/${"ListMonitors" | "TriggerMonitor"}`
  | `openstatus.status_page.v1.StatusPageService/${"ListStatusPages" | "GetStatusPageContent" | "GetPageComponent"}`
  | `openstatus.status_report.v1.StatusReportService/${"ListStatusReports" | "CreateStatusReport" | "AddStatusReportUpdate"}`
  | `openstatus.incident.v1.IncidentService/${"ListIncidents" | "SetIncidentStatus"}`;

async function rpc<T extends z.ZodTypeAny>(method: Method, body: object, schema: T): Promise<z.output<T>> {
  const { access_token } = getPreferenceValues<Preferences>();
  const response = await fetch(`${API_URL}/${method}`, {
    method: "POST",
    headers: {
      "x-openstatus-key": access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    // Connect errors are JSON: { code, message }
    const error = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(error?.message || `Request failed with status ${response.status}`);
  }
  return schema.parse(await response.json());
}

async function listAll<Item>(
  fetchPage: (page: { limit: number; offset: number }) => Promise<{ items: Item[]; totalSize: number }>,
): Promise<Item[]> {
  const all: Item[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { items, totalSize } = await fetchPage({ limit: PAGE_SIZE, offset });
    all.push(...items);
    if (offset + PAGE_SIZE >= totalSize) return all;
  }
}

// Monitors
export const listMonitors = () =>
  listAll((page) => rpc("openstatus.monitor.v1.MonitorService/ListMonitors", page, listMonitorsSchema));

export async function triggerMonitor(id: string) {
  const { success } = await rpc(
    "openstatus.monitor.v1.MonitorService/TriggerMonitor",
    { id },
    z.object({ success: z.boolean().default(false) }),
  );
  if (!success) throw new Error("The monitor could not be triggered");
}

// Status pages
export const listStatusPages = () =>
  listAll((page) => rpc("openstatus.status_page.v1.StatusPageService/ListStatusPages", page, listPagesSchema));

export async function listPageComponents(pageId: string) {
  const { components } = await rpc(
    "openstatus.status_page.v1.StatusPageService/GetStatusPageContent",
    { id: pageId },
    pageContentSchema,
  );
  return components;
}

export async function getPageComponent(id: string) {
  const { component } = await rpc(
    "openstatus.status_page.v1.StatusPageService/GetPageComponent",
    { id },
    pageComponentResponseSchema,
  );
  return component;
}

// Status reports
const toProtoReportStatus = (status: StatusReportStatus) => `STATUS_REPORT_STATUS_${status.toUpperCase()}`;

const toProtoImpact = ({ pageComponentId, impact }: ComponentImpact) => ({
  pageComponentId,
  impact: `PAGE_COMPONENT_IMPACT_${impact.toUpperCase()}`,
});

export const listStatusReports = () =>
  listAll((page) =>
    rpc("openstatus.status_report.v1.StatusReportService/ListStatusReports", page, listStatusReportsSchema),
  );

export type CreateStatusReportInput = {
  title: string;
  message: string;
  status: StatusReportStatus;
  pageId: string;
  /** Impact per affected component. Naming a component adds it to the report. */
  componentImpacts?: ComponentImpact[];
  /** Whether to email the subscribers of the page */
  notify: boolean;
  /** Defaults to now */
  date?: Date | null;
};

export async function createStatusReport({ status, date, componentImpacts, ...input }: CreateStatusReportInput) {
  const { statusReport } = await rpc(
    "openstatus.status_report.v1.StatusReportService/CreateStatusReport",
    {
      ...input,
      status: toProtoReportStatus(status),
      date: (date ?? new Date()).toISOString(),
      componentImpacts: componentImpacts?.map(toProtoImpact),
    },
    statusReportResponseSchema,
  );
  return statusReport;
}

export type AddStatusReportUpdateInput = {
  statusReportId: string;
  message: string;
  status: StatusReportStatus;
  /** Components left out keep their impact. Resolving sets them all back to operational. */
  componentImpacts?: ComponentImpact[];
  /** Whether to email the subscribers of the page */
  notify: boolean;
  /** Defaults to now */
  date?: Date | null;
};

export async function addStatusReportUpdate({ status, date, componentImpacts, ...input }: AddStatusReportUpdateInput) {
  const { statusReport } = await rpc(
    "openstatus.status_report.v1.StatusReportService/AddStatusReportUpdate",
    {
      ...input,
      status: toProtoReportStatus(status),
      date: (date ?? new Date()).toISOString(),
      componentImpacts: componentImpacts?.map(toProtoImpact),
    },
    statusReportResponseSchema,
  );
  return statusReport;
}

// Incidents
export const listIncidents = () =>
  listAll((page) => rpc("openstatus.incident.v1.IncidentService/ListIncidents", page, listIncidentsSchema));

export async function setIncidentStatus(id: string, status: IncidentStatus) {
  const { incident } = await rpc(
    "openstatus.incident.v1.IncidentService/SetIncidentStatus",
    { id, status: `INCIDENT_STATUS_${status.toUpperCase()}` },
    incidentResponseSchema,
  );
  return incident;
}

// Dashboard links
export const monitorUrl = (id: string) => `${DASHBOARD_URL}/monitors/${id}/overview`;
export const incidentUrl = (id: string) => `${DASHBOARD_URL}/incidents/${id}`;
