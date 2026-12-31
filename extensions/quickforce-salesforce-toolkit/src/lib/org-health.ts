import { LocalStorage } from "@raycast/api";
import { getConnection } from "./sfdx";
import { getTrustAlerts, TrustAlert } from "./trust";
import { withTimeout } from "./utils";

/**
 * Org health data: failed async Apex jobs, API and storage limits, today's Setup changes, and Salesforce Trust
 * alerts for the org's instance.
 * Read-only queries; the only write is caching the org's instance name in LocalStorage.
 */

// Widget runs must finish well under 30 s: connect (<= 8 s), then the jobs query, the limits request and the
// Setup changes queries (<= 10 s each) and the whole Trust lookup (<= 8 s), all running alongside each other.
const CONNECT_TIMEOUT_MS = 8000;
const QUERY_TIMEOUT_MS = 10000;
const TRUST_FETCH_TIMEOUT_MS = 5000;
const TRUST_TOTAL_TIMEOUT_MS = 8000;
const INSTANCE_CACHE_PREFIX = "org-health:instance:";
const INSTANCE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const MONITORED_JOB_TYPES = ["BatchApex", "Queueable", "Future", "ScheduledApex"] as const;

export interface FailedApexJob {
  id: string;
  className?: string;
  jobType: string;
  status: string;
  extendedStatus?: string;
  numberOfErrors: number;
  totalJobItems: number;
  /** ISO datetime. */
  completedDate: string;
}

/** One limit from the REST /limits resource, as used and max. */
export interface LimitReading {
  used: number;
  max: number;
}

export interface OrgLimitReadings {
  api?: LimitReading;
  dataStorage?: LimitReading;
  fileStorage?: LimitReading;
}

/** One Setup Audit Trail entry. */
export interface SetupChange {
  display: string;
  createdBy?: string;
  /** ISO datetime. */
  createdDate: string;
}

export interface SetupChangesToday {
  count: number;
  /** Newest first, at most three. */
  latest: SetupChange[];
}

export interface OrgHealth {
  failedJobs: FailedApexJob[];
  /**
   * Set when the jobs query failed; the limits may still be there. Plain data, not an Error: widgets cache this
   * through JSON, where an Error instance (and `instanceof`) doesn't survive.
   */
  jobsError?: { kind: "access" | "other"; message: string };
  /** Undefined when /limits couldn't be read. */
  limits?: OrgLimitReadings;
  /** Undefined when the Setup Audit Trail couldn't be read (it needs "View Setup and Configuration"). */
  setupChanges?: SetupChangesToday;
  /** Salesforce instance, e.g. "NA224". Undefined if it couldn't be determined. */
  instanceName?: string;
  /** Empty when there are no alerts or Trust couldn't be reached. */
  trustAlerts: TrustAlert[];
}

/** Thrown when the running user can't see AsyncApexJob (needs "View Setup and Configuration"). */
export class ApexJobsAccessError extends Error {
  constructor(message = "You don't have permission to view Apex jobs in this org") {
    super(message);
    this.name = "ApexJobsAccessError";
  }
}

/**
 * The org couldn't be read (connecting failed, or both the jobs and the limits did), with whatever Salesforce
 * Trust reported for the org's instance. During a Salesforce outage the org is unreachable but Trust still
 * answers, so the widget can still show the incident. The message is the original error's, so the usual
 * error classification works on it; `orgError` is the original error.
 */
export class OrgHealthUnavailableError extends Error {
  constructor(
    readonly orgError: unknown,
    readonly trustAlerts: TrustAlert[],
    readonly instanceName?: string,
  ) {
    super(orgError instanceof Error ? orgError.message : String(orgError));
    this.name = "OrgHealthUnavailableError";
  }
}

function connect(target: string) {
  return withTimeout(getConnection(target), CONNECT_TIMEOUT_MS, "Connecting to the org");
}

/** SOQL datetime literal (no milliseconds), e.g. 2026-12-12T13:00:00Z */
export function soqlDateTime(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function buildFailedJobsQuery(since: Date, limit: number): string {
  const types = MONITORED_JOB_TYPES.map((t) => `'${t}'`).join(",");
  return (
    "SELECT Id, ApexClass.Name, JobType, Status, ExtendedStatus, NumberOfErrors, TotalJobItems, CompletedDate " +
    "FROM AsyncApexJob " +
    "WHERE (Status = 'Failed' OR (Status = 'Completed' AND NumberOfErrors > 0)) " +
    `AND CompletedDate >= ${soqlDateTime(since)} ` +
    `AND JobType IN (${types}) ` +
    `ORDER BY CompletedDate DESC LIMIT ${Math.max(1, Math.floor(limit))}`
  );
}

interface AsyncApexJobRecord {
  Id: string;
  ApexClass?: { Name?: string } | null;
  JobType: string;
  Status: string;
  ExtendedStatus?: string | null;
  NumberOfErrors?: number | null;
  TotalJobItems?: number | null;
  CompletedDate: string;
}

function isAccessError(error: unknown): boolean {
  const code = (error as { errorCode?: string } | undefined)?.errorCode ?? "";
  const text = `${code} ${error instanceof Error ? error.message : String(error)}`;
  return /INSUFFICIENT_ACCESS|INVALID_TYPE|sObject type 'AsyncApexJob' is not supported/i.test(text);
}

/**
 * Async Apex jobs (batch, queueable, future, scheduled) that failed, or completed with errors,
 * in the last `hours` hours. Newest first.
 */
export async function getFailedApexJobs(
  target: string,
  options: { hours?: number; limit?: number } = {},
): Promise<FailedApexJob[]> {
  const since = new Date(Date.now() - (options.hours ?? 24) * 60 * 60 * 1000);
  const conn = await connect(target);
  let records: AsyncApexJobRecord[];
  try {
    const result = await withTimeout(
      conn.query<AsyncApexJobRecord>(buildFailedJobsQuery(since, options.limit ?? 20)),
      QUERY_TIMEOUT_MS,
      "Apex jobs query",
    );
    records = result.records;
  } catch (error) {
    if (isAccessError(error)) throw new ApexJobsAccessError();
    throw error;
  }
  return records.map((r) => ({
    id: r.Id,
    className: r.ApexClass?.Name || undefined,
    jobType: r.JobType,
    status: r.Status,
    extendedStatus: r.ExtendedStatus?.trim() || undefined,
    numberOfErrors: r.NumberOfErrors ?? 0,
    totalJobItems: r.TotalJobItems ?? 0,
    completedDate: r.CompletedDate,
  }));
}

/**
 * The org's Salesforce instance (e.g. "NA224"), cached in LocalStorage per username for 7 days.
 * @param username cache key; pass the org's username (not an alias, which can be reassigned).
 */
export async function getOrgInstanceName(target: string, username: string): Promise<string | undefined> {
  const cacheKey = `${INSTANCE_CACHE_PREFIX}${username}`;
  try {
    const cached = await LocalStorage.getItem<string>(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as { instance?: string; fetchedAt?: number };
      if (parsed.instance && parsed.fetchedAt && Date.now() - parsed.fetchedAt < INSTANCE_CACHE_TTL_MS) {
        return parsed.instance;
      }
    }
  } catch {
    // Corrupt cache entry: fall through and refetch.
  }

  const conn = await connect(target);
  const result = await withTimeout(
    conn.query<{ InstanceName?: string | null }>("SELECT InstanceName FROM Organization LIMIT 1"),
    QUERY_TIMEOUT_MS,
    "Organization query",
  );
  const instance = result.records[0]?.InstanceName?.trim() || undefined;
  if (instance) {
    await LocalStorage.setItem(cacheKey, JSON.stringify({ instance, fetchedAt: Date.now() }));
  }
  return instance;
}

/**
 * Trust alerts for the org's instance. Never throws: any failure yields no alerts, with `trustError` set so an
 * empty list isn't mistaken for an all-clear.
 */
export async function getOrgTrustAlerts(
  target: string,
  username: string,
): Promise<{ instanceName?: string; alerts: TrustAlert[]; trustError?: string }> {
  let instanceName: string | undefined;
  try {
    const alerts = await withTimeout(
      (async () => {
        instanceName = await getOrgInstanceName(target, username);
        return instanceName ? await getTrustAlerts(instanceName, { timeoutMs: TRUST_FETCH_TIMEOUT_MS }) : [];
      })(),
      TRUST_TOTAL_TIMEOUT_MS,
      "Trust lookup",
    );
    return { instanceName, alerts };
  } catch (error) {
    return { instanceName, alerts: [], trustError: error instanceof Error ? error.message : String(error) };
  }
}

type LimitsResponse = Record<string, { Max?: number; Remaining?: number } | undefined>;

function readLimit(limits: LimitsResponse, name: string): LimitReading | undefined {
  const limit = limits[name];
  if (!limit || typeof limit.Max !== "number" || typeof limit.Remaining !== "number" || limit.Max <= 0) {
    return undefined;
  }
  return { used: Math.max(0, limit.Max - limit.Remaining), max: limit.Max };
}

/** Daily API requests and data and file storage, from the REST /limits resource. */
export async function getOrgLimitReadings(target: string): Promise<OrgLimitReadings> {
  const conn = await connect(target);
  const limits = await withTimeout(conn.request<LimitsResponse>("/limits"), QUERY_TIMEOUT_MS, "Limits request");
  return {
    api: readLimit(limits, "DailyApiRequests"),
    dataStorage: readLimit(limits, "DataStorageMB"),
    fileStorage: readLimit(limits, "FileStorageMB"),
  };
}

// Skip changes Salesforce makes itself: release tasks and limit changes come from a hidden internal user
// (CreatedBy.Name is null), and recalculations from Automated Process. Integration users that agents act
// through are real users and stay in. TODAY is the running user's day, in their time zone.
const SETUP_CHANGES_TODAY_FILTER =
  "WHERE CreatedDate = TODAY AND CreatedBy.Name != null AND CreatedBy.UserType != 'AutomatedProcess'";

interface SetupAuditTrailRecord {
  Action?: string | null;
  Display?: string | null;
  CreatedDate: string;
  CreatedBy?: { Name?: string | null } | null;
}

/** How many Setup changes people made today, with the latest three for the tooltip. */
export async function getSetupChangesToday(target: string): Promise<SetupChangesToday> {
  const conn = await connect(target);
  const [count, latest] = await Promise.all([
    withTimeout(
      conn.query(`SELECT COUNT() FROM SetupAuditTrail ${SETUP_CHANGES_TODAY_FILTER}`),
      QUERY_TIMEOUT_MS,
      "Setup changes count",
    ),
    withTimeout(
      conn.query<SetupAuditTrailRecord>(
        `SELECT Action, Display, CreatedDate, CreatedBy.Name FROM SetupAuditTrail ${SETUP_CHANGES_TODAY_FILTER} ` +
          "ORDER BY CreatedDate DESC LIMIT 3",
      ),
      QUERY_TIMEOUT_MS,
      "Setup changes query",
    ),
  ]);
  return {
    count: count.totalSize,
    latest: latest.records.map((r) => ({
      display: r.Display?.replace(/\s+/g, " ").trim() || r.Action || "Setup change",
      createdBy: r.CreatedBy?.Name?.trim() || undefined,
      createdDate: r.CreatedDate,
    })),
  };
}

const SALESFORCE_MADE_FILTER = "CreatedBy.Name != null AND CreatedBy.UserType != 'AutomatedProcess'";

/**
 * Setup Audit Trail entries from the last `days` days, newest first, for the AI tools.
 * Changes Salesforce makes itself are left out unless `includeSalesforceChanges` is set.
 * `days` must be a positive whole number; `limit` is at most 200.
 */
export async function getSetupChanges(
  target: string,
  options: { days?: number; limit?: number; includeSalesforceChanges?: boolean } = {},
): Promise<(SetupChange & { section?: string; action?: string })[]> {
  const days = Math.max(1, Math.min(180, Math.floor(options.days ?? 7)));
  const limit = Math.max(1, Math.min(200, Math.floor(options.limit ?? 50)));
  const where = [`CreatedDate = LAST_N_DAYS:${days}`];
  if (!options.includeSalesforceChanges) where.push(SALESFORCE_MADE_FILTER);
  const conn = await connect(target);
  const result = await withTimeout(
    conn.query<SetupAuditTrailRecord & { Section?: string | null }>(
      `SELECT Action, Section, Display, CreatedDate, CreatedBy.Name FROM SetupAuditTrail WHERE ${where.join(" AND ")} ` +
        `ORDER BY CreatedDate DESC LIMIT ${limit}`,
    ),
    QUERY_TIMEOUT_MS,
    "Setup changes query",
  );
  return result.records.map((r) => ({
    display: r.Display?.replace(/\s+/g, " ").trim() || r.Action || "Setup change",
    section: r.Section || undefined,
    action: r.Action || undefined,
    createdBy: r.CreatedBy?.Name?.trim() || undefined,
    createdDate: r.CreatedDate,
  }));
}

/**
 * Failed jobs, limits, Setup changes and Trust alerts, fetched in parallel. One failing part doesn't hide the
 * others. It throws {@link OrgHealthUnavailableError}, carrying the Trust alerts, when connecting fails or both
 * the jobs and the limits fail. Trust is asked independently of the org, using the cached instance name.
 */
export async function getOrgHealth(
  target: string,
  username: string,
  options: { hours?: number; limit?: number } = {},
): Promise<OrgHealth> {
  // Trust doesn't depend on the org (only its instance name, cached for a week), so start it first and
  // keep its answer even if the org is down. getOrgTrustAlerts never throws.
  const trustPromise = getOrgTrustAlerts(target, username);
  const unavailable = async (error: unknown) => {
    const trust = await trustPromise;
    return new OrgHealthUnavailableError(error, trust.alerts, trust.instanceName);
  };

  // Authenticate once up front so every branch shares the cached connection.
  try {
    await connect(target);
  } catch (error) {
    throw await unavailable(error);
  }
  const [jobs, limits, setupChanges] = await Promise.allSettled([
    getFailedApexJobs(target, options),
    getOrgLimitReadings(target),
    getSetupChangesToday(target),
  ]);
  if (jobs.status === "rejected" && limits.status === "rejected") throw await unavailable(jobs.reason);
  const trustResult = await trustPromise;
  return {
    failedJobs: jobs.status === "fulfilled" ? jobs.value : [],
    jobsError:
      jobs.status === "rejected"
        ? {
            kind: jobs.reason instanceof ApexJobsAccessError ? "access" : "other",
            message: jobs.reason instanceof Error ? jobs.reason.message : String(jobs.reason),
          }
        : undefined,
    limits: limits.status === "fulfilled" ? limits.value : undefined,
    setupChanges: setupChanges.status === "fulfilled" ? setupChanges.value : undefined,
    instanceName: trustResult.instanceName,
    trustAlerts: trustResult.alerts,
  };
}
