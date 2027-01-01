/**
 * Salesforce Trust (status.salesforce.com) lookups. This is a public API: no auth,
 * and it does not count against any org's API limits.
 *
 * Response shape of GET https://api.status.salesforce.com/v1/instances/{key}/status
 * (fields used here only):
 *   { key, status, Incidents: [{ id, status: "Active" | "Resolved", type, isCore, serviceKeys,
 *       IncidentImpacts: [{ startTime, endTime | null, type, severity: "minor" | "major" }] }],
 *     Maintenances: [{ id, name, status: "Confirmed" | ..., plannedStartTime, plannedEndTime, isCore,
 *       message: { maintenanceType, availability: "fullyAvailable" | "available" | "unavailable" | ..., eventStatus } }] }
 * Incidents includes recently resolved ones, and Maintenances includes past and far-future ones,
 * so both need filtering.
 */

const TRUST_API = "https://api.status.salesforce.com/v1";
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_LOOKAHEAD_MS = 48 * 60 * 60 * 1000;

interface RawIncidentImpact {
  startTime?: string | null;
  endTime?: string | null;
  type?: string;
  severity?: string;
}

interface RawIncident {
  id?: number;
  status?: string;
  type?: string;
  isCore?: boolean;
  serviceKeys?: string[];
  IncidentImpacts?: RawIncidentImpact[];
}

interface RawMaintenance {
  id?: number;
  name?: string;
  status?: string;
  plannedStartTime?: string;
  plannedEndTime?: string;
  isCore?: boolean;
  message?: { maintenanceType?: string; availability?: string; eventStatus?: string };
}

interface RawInstanceStatus {
  key?: string;
  status?: string;
  Incidents?: RawIncident[];
  Maintenances?: RawMaintenance[];
}

export interface TrustIncident {
  kind: "incident";
  id: number;
  instanceKey: string;
  /** "Degradation", "Disruption", ... */
  type: string;
  /** Highest severity among open impacts: "major" or "minor". */
  severity: "major" | "minor";
  isCore: boolean;
  serviceKeys: string[];
  /** ISO time the earliest open impact started, if known. */
  startTime?: string;
}

export interface TrustMaintenance {
  kind: "maintenance";
  id: number;
  instanceKey: string;
  name: string;
  /** "unavailable", "available", "readOnly", ... ("fullyAvailable" ones are filtered out). */
  availability: string;
  isCore: boolean;
  plannedStartTime: string;
  plannedEndTime: string;
  inProgress: boolean;
}

export type TrustAlert = TrustIncident | TrustMaintenance;

export interface TrustAlertOptions {
  /** Request timeout in ms. Default 5000. */
  timeoutMs?: number;
  /** How far ahead to look for upcoming maintenance, in ms. Default 48 h. */
  lookaheadMs?: number;
  /** Reference time, for tests. Default now. */
  now?: number;
}

/** Public Trust page for an instance, e.g. https://status.salesforce.com/instances/NA224 */
export function trustInstanceUrl(instanceKey: string): string {
  return `https://status.salesforce.com/instances/${encodeURIComponent(instanceKey)}`;
}

/** Fetch the raw status document for an instance. Throws on network errors, timeouts and non-2xx. */
export async function fetchInstanceStatus(
  instanceKey: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<RawInstanceStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${TRUST_API}/instances/${encodeURIComponent(instanceKey)}/status`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Trust API returned ${response.status}`);
    return (await response.json()) as RawInstanceStatus;
  } finally {
    clearTimeout(timer);
  }
}

function toTime(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

/** Turn a raw status document into the incidents and maintenances worth alerting on right now. */
export function parseTrustAlerts(
  raw: RawInstanceStatus,
  instanceKey: string,
  options: Pick<TrustAlertOptions, "lookaheadMs" | "now"> = {},
): TrustAlert[] {
  const now = options.now ?? Date.now();
  const horizon = now + (options.lookaheadMs ?? DEFAULT_LOOKAHEAD_MS);
  const key = raw.key || instanceKey;

  const incidents: TrustIncident[] = [];
  for (const incident of raw.Incidents ?? []) {
    if (typeof incident.id !== "number") continue;
    if (/resolved|closed|cancel/i.test(incident.status ?? "")) continue;
    // An incident is ongoing while at least one impact has started and not ended.
    const openImpacts = (incident.IncidentImpacts ?? []).filter((impact) => {
      const start = toTime(impact.startTime);
      const end = toTime(impact.endTime);
      return (start === undefined || start <= now) && (end === undefined || end > now);
    });
    if ((incident.IncidentImpacts ?? []).length > 0 && openImpacts.length === 0) continue;
    const starts = openImpacts.map((impact) => toTime(impact.startTime)).filter((t): t is number => t !== undefined);
    incidents.push({
      kind: "incident",
      id: incident.id,
      instanceKey: key,
      type: incident.type || "Incident",
      severity: openImpacts.some((impact) => impact.severity === "major") ? "major" : "minor",
      isCore: incident.isCore === true,
      serviceKeys: incident.serviceKeys ?? [],
      startTime: starts.length > 0 ? new Date(Math.min(...starts)).toISOString() : undefined,
    });
  }

  const maintenances: TrustMaintenance[] = [];
  for (const maintenance of raw.Maintenances ?? []) {
    if (typeof maintenance.id !== "number") continue;
    if (/cancel|complete/i.test(`${maintenance.status ?? ""} ${maintenance.message?.eventStatus ?? ""}`)) continue;
    // "fullyAvailable" windows (e.g. weekly "Org Migrations") have no customer impact; skip them as noise.
    const availability = maintenance.message?.availability ?? "";
    if (availability === "fullyAvailable") continue;
    const start = toTime(maintenance.plannedStartTime);
    const end = toTime(maintenance.plannedEndTime);
    if (start === undefined || end === undefined) continue;
    if (end <= now || start > horizon) continue;
    maintenances.push({
      kind: "maintenance",
      id: maintenance.id,
      instanceKey: key,
      name: maintenance.name || "Maintenance",
      availability: availability || "unknown",
      isCore: maintenance.isCore === true,
      plannedStartTime: maintenance.plannedStartTime as string,
      plannedEndTime: maintenance.plannedEndTime as string,
      inProgress: start <= now,
    });
  }

  incidents.sort(
    (a, b) => (a.severity === b.severity ? 0 : a.severity === "major" ? -1 : 1) || Number(b.isCore) - Number(a.isCore),
  );
  maintenances.sort((a, b) => Date.parse(a.plannedStartTime) - Date.parse(b.plannedStartTime));
  return [...incidents, ...maintenances];
}

/**
 * Active incidents and maintenance in progress or starting within the lookahead window
 * for a Salesforce instance such as "NA224". Throws if Trust can't be reached.
 */
export async function getTrustAlerts(instanceKey: string, options: TrustAlertOptions = {}): Promise<TrustAlert[]> {
  const raw = await fetchInstanceStatus(instanceKey, options.timeoutMs);
  return parseTrustAlerts(raw, instanceKey, options);
}
