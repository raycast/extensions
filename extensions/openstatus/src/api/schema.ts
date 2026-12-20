import { z } from "zod";

/**
 * The API speaks proto3 JSON: enums are full names (`PERIODICITY_5M`) and fields holding their default
 * value ("", 0, false, []) are omitted. The schemas below turn that into plain lowercase values.
 */
const protoEnum = <const T extends readonly string[]>(prefix: string, values: T) =>
  z
    .string()
    .optional()
    .transform(
      (name): T[number] | "unknown" => values.find((v) => `${prefix}_${v.toUpperCase()}` === name) ?? "unknown",
    );

const text = z.string().default("");

// Monitors
export const monitorJobTypes = ["http", "tcp", "dns", "icmp", "grpc", "heartbeat"] as const;
export type MonitorJobType = (typeof monitorJobTypes)[number];

/** `REGION_FLY_AMS` -> `ams`, `REGION_KOYEB_FRA` -> `koyeb_fra` */
const regionSchema = z.string().transform((name) => name.replace(/^REGION_(FLY_)?/, "").toLowerCase());

const monitorOf = (jobType: MonitorJobType) =>
  z
    .object({
      id: z.string(),
      name: text,
      description: text,
      // HTTP monitors have a `url`, TCP/DNS/ICMP/gRPC monitors a `uri`, heartbeat monitors neither
      url: z.string().optional(),
      uri: z.string().optional(),
      // Heartbeat monitors have no periodicity
      periodicity: z
        .string()
        .transform((name) => name.replace(/^PERIODICITY_/, "").toLowerCase())
        .optional(),
      regions: z.array(regionSchema).default([]),
      active: z.boolean().default(false),
    })
    .transform(({ uri, url, ...monitor }) => ({ ...monitor, url: url ?? uri ?? "", jobType }));

export const listMonitorsSchema = z
  .object({
    httpMonitors: z.array(monitorOf("http")).default([]),
    tcpMonitors: z.array(monitorOf("tcp")).default([]),
    dnsMonitors: z.array(monitorOf("dns")).default([]),
    icmpMonitors: z.array(monitorOf("icmp")).default([]),
    grpcMonitors: z.array(monitorOf("grpc")).default([]),
    heartbeatMonitors: z.array(monitorOf("heartbeat")).default([]),
    totalSize: z.number().default(0),
  })
  .transform(({ totalSize, ...monitors }) => ({ items: Object.values(monitors).flat(), totalSize }));

export type Monitor = z.infer<typeof listMonitorsSchema>["items"][number];

// Status pages
export const pageSchema = z.object({
  id: z.string(),
  title: text,
  slug: text,
  published: z.boolean().default(false),
  customDomain: text,
});
export type Page = z.infer<typeof pageSchema>;

export const listPagesSchema = z
  .object({ statusPages: z.array(pageSchema).default([]), totalSize: z.number().default(0) })
  .transform(({ statusPages, totalSize }) => ({ items: statusPages, totalSize }));

export const pageComponentSchema = z.object({ id: z.string(), name: text, description: text });
export type PageComponent = z.infer<typeof pageComponentSchema>;

export const pageComponentResponseSchema = z.object({ component: pageComponentSchema });

export const pageContentSchema = z.object({ components: z.array(pageComponentSchema).default([]) });

// Status reports
export const statusReportStatuses = ["investigating", "identified", "monitoring", "resolved"] as const;
export type StatusReportStatus = (typeof statusReportStatuses)[number];

export const impactLabels = {
  operational: "Operational",
  degraded_performance: "Degraded performance",
  partial_outage: "Partial outage",
  major_outage: "Major outage",
} as const;
export type Impact = keyof typeof impactLabels;

export type ComponentImpact = { pageComponentId: string; impact: Impact };

export const statusReportSchema = z.object({
  id: z.string(),
  title: text,
  status: protoEnum("STATUS_REPORT_STATUS", statusReportStatuses),
  pageComponentIds: z.array(z.string()).default([]),
  createdAt: text,
  updatedAt: text,
});
export type StatusReport = z.infer<typeof statusReportSchema>;

export const statusReportResponseSchema = z.object({ statusReport: statusReportSchema });

export const listStatusReportsSchema = z
  .object({ statusReports: z.array(statusReportSchema).default([]), totalSize: z.number().default(0) })
  .transform(({ statusReports, totalSize }) => ({ items: statusReports, totalSize }));

// Incidents
export const incidentStatuses = ["open", "mitigated", "resolved", "canceled"] as const;
export type IncidentStatus = (typeof incidentStatuses)[number];

export const incidentSeverities = ["critical", "major", "minor"] as const;

export const incidentSchema = z.object({
  id: z.string(),
  title: text,
  severity: protoEnum("INCIDENT_SEVERITY", incidentSeverities),
  status: protoEnum("INCIDENT_STATUS", incidentStatuses),
  startedAt: text,
  /** Last resolution. Kept when the incident is reopened, so check `status` to know if it is resolved. */
  resolvedAt: z.string().optional(),
  /** Set once the incident is closed or canceled, after which its status can no longer change. */
  closedAt: z.string().optional(),
});
export type Incident = z.infer<typeof incidentSchema>;

export const incidentResponseSchema = z.object({ incident: incidentSchema });

export const listIncidentsSchema = z
  .object({ incidents: z.array(incidentSchema).default([]), totalSize: z.number().default(0) })
  .transform(({ incidents, totalSize }) => ({ items: incidents, totalSize }));
